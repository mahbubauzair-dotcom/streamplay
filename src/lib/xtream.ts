import "server-only"

/**
 * Xtream Codes (Geo IPTV) bridge — server side only.
 *
 * The catalog stores SYNTHETIC source urls on a reserved internal host:
 *
 *     http://xtream.live.internal/live/<stream_id>.m3u8
 *
 * `xtream.live.internal` is never resolved via DNS and never leaves this
 * module's trust boundary: the stream-proxy resolves it to the real upstream
 * (env XTREAM_HOST / XTREAM_USER / XTREAM_PASS) and rewrites manifests back
 * into synthetic space, so the real host and the line credentials are never
 * present in any client-visible url, dataset, or repository file.
 *
 * Manifest segment/child urls that point at the real upstream (optionally on
 * a post-redirect node, credentials embedded in the path) are mapped back to
 * synthetic space by `toPublicXtreamUrl`. Any url shape that does not match
 * falls back to `sanitizeXtreamUrl`, which swaps the user/pass for inert
 * markers (__XTU__/__XTP__) that only this module can reverse.
 */

export const XTREAM_PUBLIC_HOST = "xtream.live.internal"

const MARK_U = "__XTU__"
const MARK_P = "__XTP__"

export interface XtreamEnv {
  host: string
  user: string
  pass: string
  configured: boolean
}

export function xtreamEnv(): XtreamEnv {
  const host = (process.env.XTREAM_HOST ?? "").trim()
  const user = process.env.XTREAM_USER ?? ""
  const pass = process.env.XTREAM_PASS ?? ""
  return { host, user, pass, configured: Boolean(host && user && pass) }
}

export function isXtreamPublicHost(hostname: string): boolean {
  return hostname === XTREAM_PUBLIC_HOST
}

function upstreamBase(host: string): string {
  const trimmed = host.replace(/\/+$/, "")
  return /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`
}

/**
 * Synthetic catalog url -> real upstream url with credentials injected.
 * Returns null when the env is not configured or the url shape is foreign.
 */
export function resolveXtreamUpstream(publicUrl: string): string | null {
  const { host, user, pass, configured } = xtreamEnv()
  if (!configured) return null
  const escaped = XTREAM_PUBLIC_HOST.replace(/\./g, "\\.")
  const m = publicUrl.match(
    new RegExp(`^https?://${escaped}/live/([^/]+?)(\\.m3u8|\\.ts)(?:\\?.*)?$`, "i")
  )
  if (!m) return null
  return `${upstreamBase(host)}/live/${encodeURIComponent(user)}/${encodeURIComponent(pass)}/${m[1]}${m[2]}`
}

/**
 * Real upstream url (any host, credentials embedded in the /live/u/p/ path,
 * typical for post-redirect manifests and absolute segment urls) -> the
 * equivalent synthetic public url. Null when the shape is unrecognized.
 */
export function toPublicXtreamUrl(upstreamUrl: string): string | null {
  const m = upstreamUrl.match(/^https?:\/\/[^/]+\/live\/[^/]+\/[^/]+\/(.+)$/i)
  if (!m) return null
  return `http://${XTREAM_PUBLIC_HOST}/live/${m[1]}`
}

/** Replace the configured user/pass anywhere in a url with inert markers. */
export function sanitizeXtreamUrl(url: string): string {
  const { user, pass } = xtreamEnv()
  let out = url
  if (user) out = out.split(user).join(MARK_U)
  if (pass) out = out.split(pass).join(MARK_P)
  return out
}

/**
 * Reverse of {@link sanitizeXtreamUrl} for proxy inbound urls.
 * Returns null when the url carries no markers or the env is missing.
 */
export function desanitizeXtreamUrl(url: string): string | null {
  const { user, pass, configured } = xtreamEnv()
  if (!configured) return null
  if (!url.includes(MARK_U) && !url.includes(MARK_P)) return null
  return url.split(MARK_U).join(user).split(MARK_P).join(pass)
}

// ---------------------------------------------------------------------------
// Account status (used by /api/admin/iptv)
// ---------------------------------------------------------------------------

export interface XtreamAccountInfo {
  ok: boolean
  /** panel status string, e.g. "Active" — best-effort on errors */
  status?: string
  /** machine-readable failure: not_configured | USER_BAN | INVALID_AUTH | timeout | unreachable | auth_failed */
  error?: string
  /** ISO timestamp of subscription expiry, when provided */
  expiry?: string | null
  isTrial?: boolean
  maxConnections?: number | null
  activeConnections?: number | null
  /** live category count (best-effort second call) */
  categories?: number | null
}

interface XtreamUserInfo {
  status?: unknown
  exp_date?: unknown
  is_trial?: unknown
  max_connections?: unknown
  active_cons?: unknown
  auth?: unknown
}

export async function fetchXtreamAccount(timeoutMs = 9_000): Promise<XtreamAccountInfo> {
  const { host, user, pass, configured } = xtreamEnv()
  if (!configured) return { ok: false, error: "not_configured" }
  const base = upstreamBase(host)
  const auth = `username=${encodeURIComponent(user)}&password=${encodeURIComponent(pass)}`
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
      return { ok: false, error: err, ...(status ? { status } : {}) }
    }
    const ui = body.user_info ?? {}
    let categories: number | null = null
    try {
      const rc = await fetch(`${base}/player_api.php?${auth}&action=get_live_categories`, {
        signal: ctrl.signal,
        cache: "no-store",
      })
      const lc = (await rc.json().catch(() => null)) as unknown
      categories = Array.isArray(lc) ? lc.length : null
    } catch {
      /* category count is best-effort */
    }
    return {
      ok: true,
      status: typeof ui.status === "string" ? ui.status : "Active",
      expiry: ui.exp_date ? new Date(Number(ui.exp_date) * 1000).toISOString() : null,
      isTrial: Number(ui.is_trial) === 1,
      maxConnections: ui.max_connections != null ? Number(ui.max_connections) : null,
      activeConnections: ui.active_cons != null ? Number(ui.active_cons) : null,
      categories,
    }
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error && e.name === "AbortError" ? "timeout" : "unreachable",
    }
  } finally {
    clearTimeout(timer)
  }
}
