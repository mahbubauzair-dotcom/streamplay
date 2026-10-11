import { NextResponse } from "next/server"

/**
 * Stream-health community votes — server-side Supabase (PostgREST) client.
 *
 * The anon key lives ONLY in server env vars; the browser talks to
 * /api/health, never to Supabase directly. RLS policies (supabase/schema.sql)
 * constrain what the anon role can do.
 */

const SUPABASE_URL = process.env.SUPABASE_URL
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY

const TABLE = "stream_votes"
const PROBE_TTL_MS = 60_000 // remember "table missing" for a minute
const VOTE_WINDOW_MS = 60_000
const VOTE_MAX_PER_WINDOW = 12

let tableMissingUntil = 0

function configured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY)
}

function headers(extra: Record<string, string> = {}): Record<string, string> {
  return {
    apikey: SUPABASE_ANON_KEY!,
    Authorization: `Bearer ${SUPABASE_ANON_KEY!}`,
    "Content-Type": "application/json",
    ...extra,
  }
}

async function countVotes(channelId: string, vote: "up" | "down"): Promise<number> {
  const url = `${SUPABASE_URL}/rest/v1/${TABLE}?channel_id=eq.${encodeURIComponent(channelId)}&vote=eq.${vote}&select=id&limit=1`
  const res = await fetch(url, {
    headers: headers({ Prefer: "count=exact", Accept: "application/json" }),
    signal: AbortSignal.timeout(6000),
  })
  if (res.status === 404) {
    // table not created yet — PGRST205 surfaces as 404 on filtered queries
    tableMissingUntil = Date.now() + PROBE_TTL_MS
    return -1
  }
  if (!res.ok) {
    console.error(`[health] count failed ${res.status}: ${(await res.text().catch(() => "")).slice(0, 300)}`)
    return -2
  }
  const range = res.headers.get("content-range") // e.g. "0-0/42" or "*/0"
  const total = range?.split("/")[1]
  return total === "*" ? 0 : Number(total ?? 0)
}

async function myVote(channelId: string, deviceId: string): Promise<"up" | "down" | null> {
  const url = `${SUPABASE_URL}/rest/v1/${TABLE}?channel_id=eq.${encodeURIComponent(channelId)}&device_id=eq.${encodeURIComponent(deviceId)}&select=vote&limit=1`
  const res = await fetch(url, {
    headers: headers(),
    signal: AbortSignal.timeout(6000),
  })
  if (res.status === 404) {
    tableMissingUntil = Date.now() + PROBE_TTL_MS
    return null
  }
  if (!res.ok) return null
  const rows = (await res.json()) as { vote: string }[]
  return rows[0]?.vote === "up" || rows[0]?.vote === "down" ? rows[0].vote : null
}

async function upsertVote(
  channelId: string,
  deviceId: string,
  vote: "up" | "down"
): Promise<"ok" | "missing" | "error"> {
  // on_conflict must name the (channel_id, device_id) unique constraint —
  // without it PostgREST upserts against the primary key and a re-vote
  // from the same device 409s.
  const url = `${SUPABASE_URL}/rest/v1/${TABLE}?on_conflict=channel_id,device_id`
  const res = await fetch(url, {
    method: "POST",
    headers: headers({ Prefer: "resolution=merge-duplicates", Accept: "application/json" }),
    body: JSON.stringify([{ channel_id: channelId, device_id: deviceId, vote }]),
    signal: AbortSignal.timeout(6000),
  })
  if (res.status === 404) {
    tableMissingUntil = Date.now() + PROBE_TTL_MS
    return "missing"
  }
  if (!res.ok && res.status !== 201) {
    console.error(`[health] upsert failed ${res.status}: ${(await res.text().catch(() => "")).slice(0, 300)}`)
    return "error"
  }
  return "ok"
}

/* ---------------- in-memory anti-spam (per instance) ---------------- */

const voteLog = new Map<string, number[]>()

function rateLimited(deviceId: string): boolean {
  const now = Date.now()
  const hits = (voteLog.get(deviceId) ?? []).filter((t) => now - t < VOTE_WINDOW_MS)
  if (hits.length >= VOTE_MAX_PER_WINDOW) {
    voteLog.set(deviceId, hits)
    return true
  }
  hits.push(now)
  voteLog.set(deviceId, hits)
  // opportunistic cleanup
  if (voteLog.size > 5000) {
    for (const [k, v] of voteLog) {
      if (v.every((t) => now - t >= VOTE_WINDOW_MS)) voteLog.delete(k)
    }
  }
  return false
}

/* ------------------------------ GET ------------------------------ */
/* GET /api/health?channel=<id>&device=<deviceId>
   → { enabled:true, up, down, my } | { enabled:false }            */

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const channel = searchParams.get("channel")?.slice(0, 120)
  const device = searchParams.get("device")?.slice(0, 80)

  if (!configured()) return NextResponse.json({ enabled: false })
  if (!channel) return NextResponse.json({ error: "channel required" }, { status: 400 })

  if (Date.now() < tableMissingUntil) return NextResponse.json({ enabled: false })

  const [up, down] = await Promise.all([countVotes(channel, "up"), countVotes(channel, "down")])
  if (up === -1 || down === -1) return NextResponse.json({ enabled: false })
  if (up === -2 || down === -2) {
    return NextResponse.json({ error: "health backend unavailable" }, { status: 502 })
  }

  const my = device ? await myVote(channel, device) : null
  return NextResponse.json(
    { enabled: true, up, down, my },
    { headers: { "Cache-Control": "no-store" } }
  )
}

/* ------------------------------ POST ----------------------------- */
/* POST /api/health { channel, device, vote }
   → { ok:true, up, down } | { enabled:false }                      */

export async function POST(request: Request) {
  if (!configured()) return NextResponse.json({ enabled: false }, { status: 501 })

  let body: { channel?: string; device?: string; vote?: string }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 })
  }

  const channel = body.channel?.slice(0, 120)
  const device = body.device?.slice(0, 80)
  const vote = body.vote

  if (!channel || !device || (vote !== "up" && vote !== "down")) {
    return NextResponse.json(
      { error: "channel, device and vote ('up'|'down') required" },
      { status: 400 }
    )
  }
  if (rateLimited(device)) {
    return NextResponse.json({ error: "slow down" }, { status: 429 })
  }
  if (Date.now() < tableMissingUntil) {
    return NextResponse.json({ enabled: false }, { status: 501 })
  }

  const result = await upsertVote(channel, device, vote)
  if (result === "missing") return NextResponse.json({ enabled: false }, { status: 501 })
  if (result === "error") {
    return NextResponse.json({ error: "could not record vote" }, { status: 502 })
  }

  const [up, down] = await Promise.all([countVotes(channel, "up"), countVotes(channel, "down")])
  if (up < 0 || down < 0) return NextResponse.json({ ok: true })

  return NextResponse.json({ ok: true, up, down, my: vote })
}
