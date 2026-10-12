import "server-only"

/**
 * Stream status flags — Supabase-backed overlay on top of the static
 * probe data (data/channel_health.json).
 *
 *  - active=false  → channel temporarily hidden from the public directory
 *                    (2+ consecutive cron failures, or an admin unlist)
 *  - ok=true       → recent successful probe extends the healthy set
 *
 * Loaded once per server instance and refreshed on a TTL. Every failure
 * path degrades silently to the baseline (static health JSON only), so the
 * catalog keeps working with Supabase paused or the tables not yet created.
 */

const SUPABASE_URL = process.env.SUPABASE_URL
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY

const TTL_MS = 5 * 60 * 1000

export interface StreamFlag {
  ok: boolean
  active: boolean
  reason?: string
  checkedAt: string
}

interface FlagsCache {
  /** key: channel id */
  flags: Map<string, StreamFlag>
  loadedAt: number
}

const globalForFlags = globalThis as unknown as { __streamPlayFlags?: FlagsCache }

function configured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY)
}

async function fetchFlags(): Promise<Map<string, StreamFlag>> {
  if (!configured()) return new Map()
  const url = `${SUPABASE_URL}/rest/v1/latest_stream_checks?select=channel_id,ok,active,reason,checked_at`
  const res = await fetch(url, {
    headers: {
      apikey: SUPABASE_ANON_KEY!,
      Authorization: `Bearer ${SUPABASE_ANON_KEY!}`,
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  })
  if (!res.ok) throw new Error(`stream_flags ${res.status}`)
  const rows = (await res.json()) as {
    channel_id: string
    ok: boolean
    active: boolean
    reason: string | null
    checked_at: string
  }[]
  const map = new Map<string, StreamFlag>()
  for (const r of rows) {
    map.set(r.channel_id, {
      ok: r.ok,
      active: r.active,
      reason: r.reason ?? undefined,
      checkedAt: r.checked_at,
    })
  }
  return map
}

/** Refresh the in-memory flags cache if older than TTL. Never throws. */
export async function refreshStreamFlags(): Promise<void> {
  const existing = globalForFlags.__streamPlayFlags
  if (existing && Date.now() - existing.loadedAt < TTL_MS) return
  try {
    const flags = await fetchFlags()
    globalForFlags.__streamPlayFlags = { flags, loadedAt: Date.now() }
  } catch {
    // keep whatever we had (or nothing) — baseline JSON health still applies
    if (!existing) {
      globalForFlags.__streamPlayFlags = { flags: new Map(), loadedAt: Date.now() }
    }
  }
}

/** Read current flags (call refreshStreamFlags() first in route handlers). */
export function getStreamFlags(): Map<string, StreamFlag> {
  return globalForFlags.__streamPlayFlags?.flags ?? new Map()
}

/** Insert check rows (cron outcomes / admin actions). Best-effort. */
export async function insertStreamChecks(
  rows: {
    channel_id: string
    ok: boolean
    active: boolean
    reason?: string
    source: "cron" | "admin"
  }[]
): Promise<boolean> {
  if (!configured() || rows.length === 0) return false
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/stream_checks`, {
      method: "POST",
      headers: {
        apikey: SUPABASE_ANON_KEY!,
        Authorization: `Bearer ${SUPABASE_ANON_KEY!}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify(rows),
      signal: AbortSignal.timeout(8000),
    })
    return res.ok
  } catch {
    return false
  }
}

/** Fetch recent check rows for a set of channels (consecutive-failure math). */
export async function recentChecks(
  channelIds: string[],
  sinceIso: string
): Promise<Map<string, { ok: boolean; checkedAt: string }[]>> {
  const map = new Map<string, { ok: boolean; checkedAt: string }[]>()
  if (!configured() || channelIds.length === 0) return map
  const list = channelIds.slice(0, 300).map((id) => `"${id}"`).join(",")
  const url =
    `${SUPABASE_URL}/rest/v1/stream_checks` +
    `?channel_id=in.(${encodeURIComponent(list)})&checked_at=gte.${encodeURIComponent(sinceIso)}` +
    `&select=channel_id,ok,checked_at&order=checked_at.desc&limit=1000`
  try {
    const res = await fetch(url, {
      headers: {
        apikey: SUPABASE_ANON_KEY!,
        Authorization: `Bearer ${SUPABASE_ANON_KEY!}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) return map
    const rows = (await res.json()) as { channel_id: string; ok: boolean; checked_at: string }[]
    for (const r of rows) {
      const arr = map.get(r.channel_id) ?? []
      if (arr.length < 4) arr.push({ ok: r.ok, checkedAt: r.checked_at })
      map.set(r.channel_id, arr)
    }
  } catch {
    /* empty map — callers treat as "no history" */
  }
  return map
}
