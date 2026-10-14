import "server-only"
import { isPrivateHost } from "@/lib/seo/ssrf"
import { getProviderConfig, type LineId, PROVIDER_INTERNAL_HOST, LEGACY_INTERNAL_HOST, type ProviderLine } from "./config"
import {
  acquireLease,
  isContentFailure,
  isLineFailure,
  recordFailover,
  recordFailure,
  recordReported,
  recordSuccess,
  releaseLease,
  renewLease,
  selectLine,
  type FailureCategory,
} from "./pool"

/**
 * Provider upstream access — server side only.
 *
 * Builds real upstream URLs (credentials injected from env), fetches manifests
 * through the panel balancer with bounded hops/timeouts, classifies every
 * failure, and runs the bounded line-failover loop.
 *
 * SECURITY
 * - Every redirect hop is validated: http/https only, no credentials-in-URL,
 *   hostname must not resolve into a private/loopback/link-local range
 *   (SSRF guard; the synthetic .internal space is private by design and can
 *   therefore never be re-fetched as an upstream).
 * - Credential-bearing URLs are NEVER returned to callers or logs.
 */

const MANIFEST_TIMEOUT_MS = 9_000
const MAX_REDIRECT_HOPS = 4
/** maximum provider lines tried for one manifest request (bounded failover) */
const MAX_FAILOVER_ATTEMPTS = 3

const SSRF_BLOCKED_PATTERN = /\.(internal|local|localhost)$/i

export function assertSafeUpstreamUrl(raw: string): { ok: true; url: URL } | { ok: false; reason: string } {
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    return { ok: false, reason: "unparseable url" }
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return { ok: false, reason: "unsupported scheme" }
  if (u.username || u.password) return { ok: false, reason: "credentials in url" }
  const host = u.hostname.toLowerCase()
  if (SSRF_BLOCKED_PATTERN.test(host)) return { ok: false, reason: "internal host" }
  if (isPrivateHost(host)) return { ok: false, reason: "private host" }
  return { ok: true, url: u }
}

export function isProviderPublicHost(hostname: string): boolean {
  const h = hostname.toLowerCase()
  return h === PROVIDER_INTERNAL_HOST || h === LEGACY_INTERNAL_HOST
}

/** Synthetic catalog url -> { streamId, kind } (or null when foreign). */
export function parseSyntheticUrl(publicUrl: string): { streamId: string; ext: string } | null {
  const escaped = PROVIDER_INTERNAL_HOST.replace(/\./g, "\\.")
  const legacy = LEGACY_INTERNAL_HOST.replace(/\./g, "\\.")
  const m = publicUrl.match(
    new RegExp(`^https?://(?:${escaped}|${legacy})/live/([^/]+?)(\\.m3u8|\\.ts)(?:\\?.*)?$`, "i")
  )
  if (!m) return null
  if (!/^\d{1,12}$/.test(m[1])) return null
  return { streamId: m[1], ext: m[2] }
}

/** Real upstream manifest url for a line — contains credentials, server-only. */
function buildLiveUrl(baseUrl: string, line: ProviderLine, streamId: string, ext: string): string {
  return `${baseUrl}/live/${encodeURIComponent(line.user)}/${encodeURIComponent(line.pass)}/${streamId}${ext}`
}

// ---------------------------------------------------------------------------
// Failure classification
// ---------------------------------------------------------------------------

const CONNECTIONS_FULL_RE = /maximum( number of)? connections?|connection.{0,20}(exceed|reached)|too many connections|slots? (are )?(full|used|exhausted)|max.?connection/i
const AUTH_FAIL_RE = /invalid.{0,20}credential|wrong.?password|user.?not.?found|bad.?auth|credentials were not accepted/i
/** Panel answer meaning THIS channel has no backend server right now — a
 * channel fault, identical across every line, so failover is pointless. */
const CHANNEL_DEAD_RE = /no server is currently able|stream not available|channel not available/i

/** Classify an HTTP status (optionally with a bounded body snippet). */
export function classifyHttpFailure(status: number, bodySnippet = ""): FailureCategory {
  if (CHANNEL_DEAD_RE.test(bodySnippet)) return "content_gone"
  if (status === 401) return "auth_invalid"
  if (status === 403 || status === 451) {
    if (bodySnippet && CONNECTIONS_FULL_RE.test(bodySnippet)) return "connections_full"
    // this panel answers 403 "These credentials were not accepted." for bad
    // creds on the live path — that is a LINE fault, unlike a genuine geo/403
    if (bodySnippet && AUTH_FAIL_RE.test(bodySnippet)) return "auth_invalid"
    return "region_locked"
  }
  if (status === 404 || status === 410) return "content_gone"
  if (status === 429) return "connections_full"
  if (status >= 500) return "upstream_error"
  if (status === 400 && AUTH_FAIL_RE.test(bodySnippet)) return "auth_invalid"
  return "unknown"
}

/** Some panels answer 200 with a text body that is not a manifest. */
export function classifyBadBody(bodySnippet: string): FailureCategory | null {
  if (CHANNEL_DEAD_RE.test(bodySnippet)) return "content_gone"
  if (CONNECTIONS_FULL_RE.test(bodySnippet)) return "connections_full"
  if (AUTH_FAIL_RE.test(bodySnippet)) return "auth_invalid"
  return null
}

export function isRetryableCategory(c: FailureCategory): boolean {
  return isLineFailure(c) && !isContentFailure(c)
}

// ---------------------------------------------------------------------------
// Failover manifest fetch
// ---------------------------------------------------------------------------

export interface ManifestResult {
  ok: boolean
  /** upstream response when ok (manifest or error body already consumed) */
  text?: string
  contentType?: string
  finalUrl?: string
  line?: LineId
  category?: FailureCategory
  httpStatus?: number
  attempts: { line: LineId; category: FailureCategory }[]
}

interface HopResult {
  res: Response | null
  finalUrl: string
  errorCategory: FailureCategory | null
}

/**
 * Follow redirects manually with per-hop validation. The timeout bounds the
 * connect + response-headers phase only — once headers arrive the timer is
 * cleared so large segment bodies can stream through without being killed.
 * `externalSignal` (the inbound request's abort signal) propagates client
 * disconnects so stale sessions are cancelled promptly.
 */
async function fetchWithHops(
  url: string,
  timeoutMs: number,
  extraHeaders: Record<string, string>,
  externalSignal?: AbortSignal
): Promise<HopResult> {
  let current = url
  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
    const safe = assertSafeUpstreamUrl(current)
    if (!safe.ok) return { res: null, finalUrl: current, errorCategory: "unreachable" }
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), timeoutMs)
    const onExternalAbort = () => ctrl.abort()
    if (externalSignal) {
      if (externalSignal.aborted) {
        clearTimeout(timer)
        return { res: null, finalUrl: current, errorCategory: "unreachable" }
      }
      externalSignal.addEventListener("abort", onExternalAbort, { once: true })
    }
    try {
      const res = await fetch(safe.url, {
        headers: { "User-Agent": DEFAULT_UA, Accept: "*/*", ...extraHeaders },
        redirect: "manual",
        signal: ctrl.signal,
        cache: "no-store",
      })
      // headers arrived — stop the header-phase timeout
      clearTimeout(timer)
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location")
        if (!loc) return { res, finalUrl: current, errorCategory: "upstream_error" }
        current = new URL(loc, safe.url).toString()
        continue
      }
      return { res, finalUrl: current, errorCategory: null }
    } catch (e) {
      const aborted = e instanceof Error && (e.name === "AbortError" || e.name === "TimeoutError")
      return {
        res: null,
        finalUrl: current,
        errorCategory: aborted
          ? externalSignal?.aborted
            ? "unreachable" // client went away — not a provider fault
            : "timeout"
          : "unreachable",
      }
    } finally {
      clearTimeout(timer)
      if (externalSignal) externalSignal.removeEventListener("abort", onExternalAbort)
    }
  }
  return { res: null, finalUrl: url, errorCategory: "upstream_error" }
}

const DEFAULT_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36 VLC/3.0.20"

/**
 * Fetch a provider live manifest with bounded line failover.
 * On success the line lease is acquired/renewed for the channel.
 */
export async function fetchLiveManifest(
  channelId: string,
  streamId: string,
  ext = ".m3u8"
): Promise<ManifestResult> {
  const cfg = getProviderConfig()
  if (!cfg.configured) {
    return { ok: false, category: "unknown", attempts: [] }
  }

  const attempts: { line: LineId; category: FailureCategory }[] = []
  const tried = new Set<LineId>()
  const maxAttempts = Math.min(cfg.lines.length, MAX_FAILOVER_ATTEMPTS)

  for (let i = 0; i < maxAttempts; i++) {
    const sel = selectLine(channelId)
    if (!sel.ok) {
      return {
        ok: false,
        category: sel.error === "all_busy" ? "connections_full" : "unknown",
        attempts,
      }
    }
    const line = sel.line
    tried.add(line.id)

    const url = buildLiveUrl(cfg.baseUrl, line, streamId, ext)
    const { res, finalUrl, errorCategory } = await fetchWithHops(url, MANIFEST_TIMEOUT_MS, {})

    if (errorCategory) {
      recordFailure(line.id, errorCategory, { channelId })
      attempts.push({ line: line.id, category: errorCategory })
      releaseLease(line.id, channelId)
      continue
    }

    // res is non-null here
    const status = res!.status
    if (status !== 200) {
      let snippet = ""
      try {
        snippet = (await res!.text()).slice(0, 400)
      } catch {
        /* body unreadable */
      }
      const category = classifyHttpFailure(status, snippet)
      attempts.push({ line: line.id, category })
      if (isContentFailure(category)) {
        // geo/forbidden/404: report, never cycle lines to dodge restrictions
        recordReported(line.id, category, { channelId, detail: `HTTP ${status}` })
        releaseLease(line.id, channelId)
        return { ok: false, category, httpStatus: status, attempts }
      }
      recordFailure(line.id, category, { channelId, detail: `HTTP ${status}` })
      releaseLease(line.id, channelId)
      continue
    }

    // 200 — but panels sometimes answer 200 with an error text body
    let text = ""
    try {
      text = await res!.text()
    } catch {
      recordFailure(line.id, "upstream_error", { channelId, detail: "body read failed" })
      attempts.push({ line: line.id, category: "upstream_error" })
      releaseLease(line.id, channelId)
      continue
    }
    const looksLikeManifest = /#EXTM3U|#EXT-X/i.test(text.slice(0, 200))
    if (!looksLikeManifest) {
      const bad = classifyBadBody(text.slice(0, 400))
      const category = bad ?? "upstream_error"
      attempts.push({ line: line.id, category })
      if (bad && isContentFailure(bad)) {
        recordReported(line.id, bad, { channelId })
        releaseLease(line.id, channelId)
        return { ok: false, category: bad, httpStatus: 200, attempts }
      }
      recordFailure(line.id, category, { channelId, detail: "non-manifest body" })
      releaseLease(line.id, channelId)
      continue
    }

    // success
    recordSuccess(line.id)
    acquireLease(line.id, channelId)
    return {
      ok: true,
      text,
      contentType: res!.headers.get("content-type") ?? "application/vnd.apple.mpegurl",
      finalUrl,
      line: line.id,
      attempts,
    }
  }

  return { ok: false, category: attempts.at(-1)?.category ?? "unknown", attempts }
}

export { renewLease, releaseLease }
export { fetchWithHops }
