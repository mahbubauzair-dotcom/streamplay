import { NextRequest, NextResponse } from "next/server"
import { getChannelFull, queryChannels } from "@/lib/catalog"
import { probeBatch, probeChannel } from "@/lib/probe"
import { insertStreamChecks, recentChecks, refreshStreamFlags } from "@/lib/stream-flags"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
// bounded work per invocation — a full probe cycle spreads across slices
export const maxDuration = 60

/**
 * Automated stream-health worker (Vercel Cron → this route).
 *
 * Each invocation probes one deterministic slice of the top-ranked directory
 * (no shared state needed — the slice is derived from the clock), so the whole
 * top of the catalog cycles without any single invocation being heavy.
 *
 * Honesty policy: one failed probe never hides a channel. A channel is only
 * unlisted after 2 consecutive failed checks; any later success re-lists it.
 * Results land in Supabase (stream_checks); with Supabase unavailable the
 * run still reports outcomes but cannot persist them.
 */

const SLICES = 8
const SLICE_MS = 24 * 60 * 60 * 1000 // slice advances once per day (Hobby plan = daily crons)
const SLICE_SIZE = 120 // 8 × 120 ≈ top ~960 per sweep; a run finishes well inside the 60s cap
const CONSECUTIVE_FAILS_TO_UNLIST = 2
const HISTORY_WINDOW_HOURS = 48

function authorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret) return true // not configured — endpoint stays open (Vercel Cron)
  const header = req.headers.get("authorization") ?? ""
  return header === `Bearer ${secret}`
}

export async function GET(req: NextRequest) {
  if (!authorized(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 })
  }

  const singleChannel = req.nextUrl.searchParams.get("channel")

  // single-channel mode (admin panel "probe now")
  if (singleChannel) {
    const ch = getChannelFull(singleChannel)
    if (!ch) return NextResponse.json({ error: "unknown channel" }, { status: 404 })
    const result = await probeChannel(ch.sources as { u: string }[])
    await insertStreamChecks([
      {
        channel_id: ch.id,
        ok: result.ok,
        active: true, // a single probe never unlists by itself
        reason: result.ok ? "ok" : result.reason ?? "failed",
        source: "admin",
      },
    ])
    await refreshStreamFlags()
    return NextResponse.json({ channel: ch.id, ...result })
  }

  // slice mode (cron)
  await refreshStreamFlags()
  // deterministic slice over the ranked directory (relevance = healthy-first)
  const sliceIdx = Math.floor(Date.now() / SLICE_MS) % SLICES
  const page = sliceIdx + 1
  const batch = queryChannels({
    sort: "relevance",
    limit: SLICE_SIZE,
    page,
    includeHidden: true,
  })

  const started = Date.now()
  const results = await probeBatch(batch.items, async (c) => {
    const full = getChannelFull(c.id)
    if (!full) return { id: c.id, ok: false, reason: "gone" }
    const r = await probeChannel(full.sources as { u: string }[])
    return { id: c.id, ...r }
  })

  // consecutive-failure check for the failures only
  const failed = results.filter((r) => !r.ok).map((r) => r.id)
  const since = new Date(Date.now() - HISTORY_WINDOW_HOURS * 3600_000).toISOString()
  const history = await recentChecks(failed, since)

  const rows = results.map((r) => {
    if (r.ok) {
      return {
        channel_id: r.id,
        ok: true,
        active: true,
        reason: r.reason ?? "ok",
        source: "cron" as const,
      }
    }
    const prior = (history.get(r.id) ?? []).filter((h) => !h.ok)
    const consecutive = Math.min(prior.length + 1, 4)
    const shouldUnlist = consecutive >= CONSECUTIVE_FAILS_TO_UNLIST
    return {
      channel_id: r.id,
      ok: false,
      active: !shouldUnlist,
      reason: shouldUnlist ? `down-x${consecutive}` : `awaiting-recheck(${consecutive})`,
      source: "cron" as const,
    }
  })

  const persisted = await insertStreamChecks(rows)
  if (persisted) await refreshStreamFlags()

  return NextResponse.json({
    slice: `${sliceIdx + 1}/${SLICES}`,
    probed: results.length,
    ok: results.filter((r) => r.ok).length,
    unlisted: rows.filter((r) => !r.active).length,
    persisted,
    elapsedMs: Date.now() - started,
  })
}
