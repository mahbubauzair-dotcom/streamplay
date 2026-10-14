import "server-only"
import crypto from "crypto"

/**
 * Xtream Codes (Geo IPTV) bridge — server side only.
 *
 * The catalog stores SYNTHETIC source urls on a reserved internal host:
 *
 *     http://xtream.live.internal/live/<stream_id>.m3u8
 *
 * `xtream.live.internal` is never resolved via DNS and never leaves this
 * module's trust boundary: the stream-proxy resolves it to the real upstream
 * (env XTREAM_HOST + line pool) and rewrites manifests back into synthetic
 * space, so the real hostnames and the line credentials are never present in
 * any client-visible url, dataset, or repository file.
 *
 * Manifests are followed through the panel balancer to per-stream auth nodes
 * (e.g. http://<node>.<provider>/auth/<opaque-token>.m3u8). Child urls from
 * those manifests are packed into signed tokens:
 *
 *     http://xtream.live.internal/via/<base64url(realUrl)>.<hmac>
 *
 * so the browser only ever talks to /api/stream-proxy, and the proxy only
 * unpacks tokens it has signed itself (HMAC-SHA256 over the payload).
 *
 * Line pool: XTREAM_LINES="user:pass,user:pass,…" (fallback XTREAM_USER /
 * XTREAM_PASS). Each channel deterministically maps to one line (hash of
 * channel id + UTC day), spreading concurrent viewers across lines — with
 * 1-connection lines, N pool lines ≈ N simultaneous viewers.
 */

export const XTREAM_PUBLIC_HOST = "xtream.live.internal"

interface XtreamLine {
  user: string
  pass: string
}

export interface XtreamEnv {
  host: string
  lines: XtreamLine[]
  signKey: string
  configured: boolean
}

export function xtreamEnv(): XtreamEnv {
  const host = (process.env.XTREAM_HOST ?? "").trim()
  const signKey = (process.env.XTREAM_SIGN_KEY ?? process.env.XTREAM_PASS ?? "").trim()
  const lines: XtreamLine[] = []
  const poolRaw = (process.env.XTREAM_LINES ?? "").trim()
  if (poolRaw) {
    for (const entry of poolRaw.split(",")) {
      const idx = entry.indexOf(":")
      if (idx <= 0) continue
      const user = entry.slice(0, idx).trim()
      const pass = entry.slice(idx + 1).trim()
      if (user && pass) lines.push({ user, pass })
    }
  }
  if (lines.length === 0) {
    const user = (process.env.XTREAM_USER ?? "").trim()
    const pass = (process.env.XTREAM_PASS ?? "").trim()
    if (user && pass) lines.push({ user, pass })
  }
  return { host, lines, signKey, configured: Boolean(host && lines.length > 0) }
}

export function isXtreamPublicHost(hostname: string): boolean {
  return hostname === XTREAM_PUBLIC_HOST
}

function upstreamBase(host: string): string {
  const trimmed = host.replace(/\/+$/, "")
  return /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`
}

/** Deterministic 32-bit hash (FNV-1a). */
function fnv1a(str: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/**
 * Pick the pool line for a channel: stable within a UTC day, evenly spread
 * across lines, rotating daily so a channel stuck on a dead line rotates.
 */
export function pickXtreamLine(channelId: string): XtreamLine | null {
  const { lines } = xtreamEnv()
  if (lines.length === 0) return null
  const day = Math.floor(Date.now() / 86_400_000)
  return lines[fnv1a(`${channelId}:${day}`) % lines.length]
}

// ---------------------------------------------------------------------------
// Signed /via/ tokens for manifest child urls
// ---------------------------------------------------------------------------

function b64url(buf: Buffer | string): string {
  return Buffer.from(buf).toString("base64url")
}

function sign(payload: string, key: string): string {
  return crypto.createHmac("sha256", key).update(payload).digest("base64url").slice(0, 22)
}

/**
 * Pack any upstream (child) url into a signed synthetic url the proxy can
 * unpack. Payload length is bounded to keep proxy query strings sane (~4 KB).
 */
export function packXtreamVia(realUrl: string): string | null {
  const { signKey, configured } = xtreamEnv()
  if (!configured || !signKey) return null
  if (realUrl.length > 3_000) return null
  const payload = b64url(realUrl)
  return `http://${XTREAM_PUBLIC_HOST}/via/${payload}.${sign(payload, signKey)}`
}

function unpackXtreamVia(token: string, key: string): string | null {
  const dot = token.lastIndexOf(".")
  if (dot <= 0) return null
  const payload = token.slice(0, dot)
  const sig = token.slice(dot + 1)
  const expected = sign(payload, key)
  if (
    sig.length !== expected.length ||
    !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
  ) {
    return null
  }
  try {
    const real = Buffer.from(payload, "base64url").toString("utf-8")
    if (!/^https?:\/\//i.test(real)) return null
    return real
  } catch {
    return null
  }
}

/**
 * Synthetic catalog url -> real upstream url with credentials injected.
 * Handles both shapes:
 *   /live/<stream_id>.m3u8|.ts   -> panel url (line picked from the pool)
 *   /via/<payload>.<sig>         -> signed child url (segments, keys, sub-playlists)
 * Returns null when the env is not configured or the url shape is foreign.
 */
export function resolveXtreamUpstream(publicUrl: string, channelId = ""): string | null {
  const { host, signKey, configured } = xtreamEnv()
  if (!configured) return null
  const escaped = XTREAM_PUBLIC_HOST.replace(/\./g, "\\.")
  const m = publicUrl.match(
    new RegExp(`^https?://${escaped}/live/([^/]+?)(\\.m3u8|\\.ts)(?:\\?.*)?$`, "i")
  )
  if (m) {
    const line = pickXtreamLine(channelId)
    if (!line) return null
    return `${upstreamBase(host)}/live/${encodeURIComponent(line.user)}/${encodeURIComponent(line.pass)}/${m[1]}${m[2]}`
  }
  const v = publicUrl.match(new RegExp(`^https?://${escaped}/via/([^/]+?)(?:\\?.*)?$`, "i"))
  if (v && signKey) {
    return unpackXtreamVia(v[1], signKey)
  }
  return null
}

/** True when the url belongs to the synthetic host space. */
export function isXtreamPublicUrl(publicUrl: string): boolean {
  try {
    return isXtreamPublicHost(new URL(publicUrl).hostname)
  } catch {
    return false
  }
}

// ---------------------------------------------------------------------------
// Account status (used by /api/admin/iptv) — per line, credentials by param
// ---------------------------------------------------------------------------

export interface XtreamAccountInfo {
  ok: boolean
  user?: string
  /** panel status string, e.g. "Active" — best-effort on errors */
  status?: string
  /** machine-readable failure: not_configured | USER_BAN | INVALID_AUTH | timeout | unreachable | auth_failed */
  error?: string
  /** ISO timestamp of subscription expiry, when provided */
  expiry?: string | null
  isTrial?: boolean
  maxConnections?: number | null
  activeConnections?: number | null
}

interface XtreamUserInfo {
  status?: unknown
  exp_date?: unknown
  is_trial?: unknown
  max_connections?: unknown
  active_cons?: unknown
  auth?: unknown
}

export async function fetchXtreamAccount(
  creds?: XtreamLine,
  timeoutMs = 9_000
): Promise<XtreamAccountInfo> {
  const { host, lines, configured } = xtreamEnv()
  const line = creds ?? lines[0]
  if (!configured || !line) return { ok: false, error: "not_configured" }
  const base = upstreamBase(host)
  const auth = `username=${encodeURIComponent(line.user)}&password=${encodeURIComponent(line.pass)}`
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(`${base}/player_api.php?${auth}`, {
      signal: ctrl.signal,
      cache: "no-store",
    })
    const body = (await res.json().catch(() => null)) as
      | { user_info?: XtreamUserInfo; error?: unknown }
      | null
    const baseInfo = { user: line.user }
    if (!body || body.error || (body.user_info as XtreamUserInfo | undefined)?.auth !== 1) {
      const err = String(body?.error ?? "auth_failed")
      const status =
        err === "USER_BAN"
          ? "Banned"
          : err === "INVALID_AUTH"
            ? "Invalid credentials"
            : err === "AUTH_EXPIRED"
              ? "Expired"
              : undefined
      return { ...baseInfo, ok: false, error: err, ...(status ? { status } : {}) }
    }
    const ui = body.user_info ?? {}
    return {
      ...baseInfo,
      ok: true,
      status: typeof ui.status === "string" ? ui.status : "Active",
      expiry: ui.exp_date ? new Date(Number(ui.exp_date) * 1000).toISOString() : null,
      isTrial: Number(ui.is_trial) === 1,
      maxConnections: ui.max_connections != null ? Number(ui.max_connections) : null,
      activeConnections: ui.active_cons != null ? Number(ui.active_cons) : null,
    }
  } catch (e) {
    return {
      user: line.user,
      ok: false,
      error: e instanceof Error && e.name === "AbortError" ? "timeout" : "unreachable",
    }
  } finally {
    clearTimeout(timer)
  }
}

/** Check every pool line in parallel (admin panel view). */
export function fetchAllXtreamAccounts(timeoutMs = 9_000): Promise<XtreamAccountInfo[]> {
  const { lines } = xtreamEnv()
  return Promise.all(lines.map((l) => fetchXtreamAccount(l, timeoutMs)))
}
