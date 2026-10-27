import "server-only"

/**
 * Media-relay origin gate.
 *
 * The stream relays (/api/zeo/vod, /api/stream-proxy, /api/logo-proxy) never
 * expose provider credentials, but a clone site could still hotlink the
 * relays themselves and re-stream the whole catalogue through our lines.
 *
 * Rule (browsers guarantee this): a media/XHR request made FROM another site
 * carries an Origin (and/or Referer) header pointing at THAT site; our own
 * same-origin player requests carry NO Origin header (or our own host).
 * So: allow when the header is absent or matches the deployment's own host;
 * block any foreign cross-origin caller. `Origin: null` (sandboxed frames,
 * certain redirects) is blocked — the app never produces it.
 *
 * Deliberately honest scope: this stops browser-based hotlinking/clones.
 * Server-side pullers that send no headers cannot be distinguished from
 * native players — that residual risk is documented in docs/privacy.md.
 */

export function isAllowedMediaOrigin(
  originHeader: string | null,
  refererHeader: string | null,
  requestHost: string | null
): boolean {
  const hosts = new Set<string>()
  if (requestHost) hosts.add(requestHost.toLowerCase().split(":")[0])
  // deployments behind proxies may serve several domains; the site URL is the
  // canonical one — both are accepted
  const configured = process.env.NEXT_PUBLIC_SITE_URL
  if (configured) {
    try {
      hosts.add(new URL(configured).hostname.toLowerCase())
    } catch {
      /* ignore malformed config */
    }
  }
  // local development — only when the deployment itself is local
  const reqHost = requestHost?.toLowerCase().split(":")[0] ?? null
  if (reqHost === "localhost" || reqHost === "127.0.0.1") {
    hosts.add("localhost")
    hosts.add("127.0.0.1")
  }

  const hostOf = (value: string | null): string | null => {
    if (!value) return null
    try {
      return new URL(value).hostname.toLowerCase()
    } catch {
      return null
    }
  }

  if (originHeader != null) {
    if (originHeader === "null") return false
    const originHost = hostOf(originHeader)
    if (!originHost || !hosts.has(originHost)) return false
    return true
  }

  if (refererHeader != null) {
    const refererHost = hostOf(refererHeader)
    if (!refererHost || !hosts.has(refererHost)) return false
  }
  return true
}
