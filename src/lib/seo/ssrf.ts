/**
 * SSRF guards for the SEO module.
 *
 * Design rule: the scanner only ever scans ITS OWN origin. There is no
 * API surface that accepts an arbitrary target — every URL must sit on the
 * same origin the scan was started from. Redirects are followed manually and
 * each hop is re-validated. This makes SSRF impossible by construction:
 * an admin (or attacker with the admin token) can never pivot the scanner
 * toward localhost, private ranges, cloud metadata endpoints, or third
 * parties.
 *
 * Allowed schemes: http/https only. Credentials in URL (`user:pass@host`)
 * are rejected. Non-default ports are rejected for public hosts (the site
 * serves on 80/443). Literal-IP hosts must be public; loopback/link-local/
 * private/multicast/reserved ranges are always rejected.
 */

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata",
  "metadata.google.internal",
])

export type UrlCheck = { ok: true } | { ok: false; reason: string }

function isPrivateIpv4(host: string): boolean {
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (!m) return false
  const [a, b] = [Number(m[1]), Number(m[2])]
  if ([a, b, Number(m[3]), Number(m[4])].some((n) => n > 255)) return true // malformed
  if (a === 10 || a === 127 || a === 0) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  if (a === 169 && b === 254) return true // link-local incl. cloud metadata
  if (a === 100 && b >= 64 && b <= 127) return true // CGNAT
  if (a >= 224) return true // multicast + reserved
  return false
}

function isPrivateIpv6(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, "").toLowerCase()
  if (h === "::1" || h === "::" || h === "::ffff:127.0.0.1") return true
  if (h.startsWith("fe80") || h.startsWith("fc") || h.startsWith("fd")) return true // link-local / ULA
  if (h.startsWith("ff")) return true // multicast
  const v4mapped = h.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)
  if (v4mapped) return isPrivateIpv4(v4mapped[1])
  return false
}

export function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "")
  if (BLOCKED_HOSTNAMES.has(host)) return true
  if (host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return true
  if (isPrivateIpv4(host)) return true
  if (host.includes(":") && isPrivateIpv6(host)) return true
  return false
}

/**
 * Validate that `url` may be fetched as part of a self-origin scan.
 * `origin` is the scan origin (e.g. "https://stream.playbeatdigital.store").
 *
 * The scan origin's own host is always acceptable (it IS the target site —
 * this keeps local dev self-scans on localhost working). Any host OTHER than
 * the origin host is unreachable here anyway (cross-origin is rejected), but
 * we still run the private-host check as defense-in-depth against logic
 * changes, and we keep scheme/credentials/redirect-hop validation strict.
 */
export function checkSameOriginUrl(url: string, origin: string): UrlCheck {
  let u: URL
  let o: URL
  try {
    u = new URL(url)
  } catch {
    return { ok: false, reason: "unparseable url" }
  }
  try {
    o = new URL(origin)
  } catch {
    return { ok: false, reason: "bad origin" }
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    return { ok: false, reason: `scheme ${u.protocol} not allowed` }
  }
  if (u.username || u.password) return { ok: false, reason: "credentials in url not allowed" }
  const sameHost = u.hostname.toLowerCase().replace(/\.$/, "") === o.hostname.toLowerCase().replace(/\.$/, "")
  if (u.origin !== o.origin) return { ok: false, reason: "cross-origin" }
  if (!sameHost && isPrivateHost(u.hostname)) return { ok: false, reason: `private host blocked: ${u.hostname}` }
  return { ok: true }
}

export const MAX_REDIRECTS = 3

export interface SafeFetchResult {
  ok: boolean
  status: number
  finalUrl: string
  body: string | null
  redirected: boolean
  crossOriginRedirect: boolean
  error?: string
  elapsedMs: number
  contentType: string
  /** X-Robots-Tag response header value ("" when absent). Google honours this
   * on top of meta robots — a noindex here hides the page from search. */
  xRobotsTag: string
}

/**
 * Fetch with manual redirect handling: every hop must be same-origin with
 * the scan origin and pass all private-host checks. Cross-origin redirects
 * are reported, not followed (the page then counts as "redirects off-site").
 */
export async function safeFetch(
  url: string,
  origin: string,
  opts: { timeoutMs?: number; maxBytes?: number; method?: string } = {}
): Promise<SafeFetchResult> {
  const timeoutMs = opts.timeoutMs ?? 8000
  const maxBytes = opts.maxBytes ?? 2_000_000
  const started = Date.now()
  let current = url
  let crossOriginRedirect = false

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const check = checkSameOriginUrl(current, origin)
    if (!check.ok) {
      return {
        ok: false,
        status: 0,
        finalUrl: current,
        body: null,
        redirected: hop > 0,
        crossOriginRedirect,
        error: check.reason,
        contentType: "",
        xRobotsTag: "",
        elapsedMs: Date.now() - started,
      }
    }
    const ac = new AbortController()
    const timer = setTimeout(() => ac.abort(), timeoutMs)
    let res: Response
    try {
      res = await fetch(current, {
        method: opts.method ?? "GET",
        redirect: "manual",
        signal: ac.signal,
        headers: { "user-agent": "StreamPlaySEOBot/1.0 (self-audit)" },
      })
    } catch (e) {
      clearTimeout(timer)
      return {
        ok: false,
        status: 0,
        finalUrl: current,
        body: null,
        redirected: hop > 0,
        crossOriginRedirect,
        error: e instanceof Error && e.name === "AbortError" ? `timeout after ${timeoutMs}ms` : "network error",
        contentType: "",
        xRobotsTag: "",
        elapsedMs: Date.now() - started,
      }
    }
    clearTimeout(timer)

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location")
      if (!loc) {
        return { ok: false, status: res.status, finalUrl: current, body: null, redirected: hop > 0, crossOriginRedirect, error: "redirect without location", contentType: "", xRobotsTag: "", elapsedMs: Date.now() - started }
      }
      const next = new URL(loc, current).toString()
      if (new URL(next).origin !== new URL(origin).origin) {
        crossOriginRedirect = true
        return { ok: false, status: res.status, finalUrl: next, body: null, redirected: true, crossOriginRedirect, error: "redirects off-site", contentType: "", xRobotsTag: "", elapsedMs: Date.now() - started }
      }
      current = next
      continue
    }

    const ct = res.headers.get("content-type") ?? ""
    let body: string | null = null
    if (res.body && (ct.includes("text") || ct.includes("json") || ct.includes("xml") || ct === "")) {
      const raw = await res.text()
      body = raw.length > maxBytes ? raw.slice(0, maxBytes) : raw
    }
    return {
      ok: res.ok,
      status: res.status,
      finalUrl: current,
      body,
      redirected: hop > 0,
      crossOriginRedirect,
      contentType: ct,
      xRobotsTag: res.headers.get("x-robots-tag") ?? "",
      elapsedMs: Date.now() - started,
    }
  }

  return { ok: false, status: 0, finalUrl: current, body: null, redirected: true, crossOriginRedirect, error: "too many redirects", contentType: "", xRobotsTag: "", elapsedMs: Date.now() - started }
}
