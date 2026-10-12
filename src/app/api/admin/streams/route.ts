import { NextRequest, NextResponse } from "next/server"
import { getFlagsFor, queryChannels, type QueryResult } from "@/lib/catalog"
import { insertStreamChecks, refreshStreamFlags } from "@/lib/stream-flags"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * Admin stream panel API — token-gated via the ADMIN_TOKEN env var.
 *
 *   GET  /api/admin/streams?q=...&page=1     search the directory (incl. hidden)
 *   POST /api/admin/streams                  { channelId, action } where action is
 *                                            "unlist" | "restore" | "probe"
 *
 * If ADMIN_TOKEN is not set the API reports itself as not configured instead
 * of pretending to work — the panel then shows setup instructions.
 */

function tokenOk(req: NextRequest): boolean {
  const token = process.env.ADMIN_TOKEN
  if (!token) return false
  const header = req.headers.get("authorization") ?? ""
  return header === `Bearer ${token}`
}

function unauthorized() {
  return NextResponse.json(
    { error: "unauthorized", configured: Boolean(process.env.ADMIN_TOKEN) },
    { status: 401 }
  )
}

export async function GET(req: NextRequest) {
  if (!tokenOk(req)) return unauthorized()
  const sp = req.nextUrl.searchParams
  const result: QueryResult = queryChannels({
    q: sp.get("q") ?? undefined,
    country: sp.get("country") ?? undefined,
    category: sp.get("category") ?? undefined,
    sort: "relevance",
    page: Number(sp.get("page")) || 1,
    limit: Math.min(120, Number(sp.get("limit")) || 40),
    includeHidden: true, // admin sees unlisted channels too
  })
  const flags = getFlagsFor(result.items.map((c) => c.id))
  await refreshStreamFlags()
  return NextResponse.json({ ...result, flags })
}

export async function POST(req: NextRequest) {
  if (!tokenOk(req)) return unauthorized()
  let body: { channelId?: string; action?: string }
  try {
    body = (await req.json()) as typeof body
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 })
  }
  const { channelId, action } = body
  if (!channelId || !action) {
    return NextResponse.json({ error: "channelId and action required" }, { status: 400 })
  }
  if (!["unlist", "restore"].includes(action)) {
    return NextResponse.json({ error: "unknown action" }, { status: 400 })
  }

  const unlist = action === "unlist"
  const ok = await insertStreamChecks([
    {
      channel_id: channelId,
      // unlist rows record the channel as not-ok; restore rows as ok
      ok: !unlist,
      active: !unlist,
      reason: unlist ? "admin-unlist" : "admin-restore",
      source: "admin",
    },
  ])
  if (!ok) {
    return NextResponse.json(
      { error: "could not persist (is Supabase configured and schema-phase2.sql applied?)" },
      { status: 503 }
    )
  }
  await refreshStreamFlags()
  return NextResponse.json({ ok: true, channelId, action })
}
