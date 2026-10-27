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
 * Trusted viewer surfaces: the IM chat preview proxies render the site from
 * session-scoped subdomains (e.g. preview-chat-<id>.space-z.ai). Those are
 * first-party viewing surfaces provided for the owner — not clones — so
 * requests whose Origin/Referer/Host resolves to a trusted suffix bypass the
 * foreign-origin block. Override/extend via MEDIA_TRUSTED_ORIGIN_SUFFIXES
 * (comma-separated domain suffixes).
 *
 * Deliberately honest scope: this stops browser-based hotlinking/clones.
 * Server-side pullers that send no headers cannot be distinguished from
 * native players — that residual risk is documented in docs/privacy.md.
 */

// lazy so env overrides (tests, runtime config) are always honored
function trustedOriginSuffixes(): string[] {
  return (process.env.MEDIA_TRUSTED_ORIGIN_SUFFIXES ?? ".space-z.ai")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .map((s) => (s.startsWith(".") ? s : `.${s}`))
}

const hostOf = (value: string | null | undefined): string | null => {
  if (!value) return null
  try {
    return new URL(value).hostname.toLowerCase()
  } catch {
    // bare host values (e.g. the Host header "example.com:443")
    const bare = value.split(":")[0].toLowerCase()
    return /^[a-z0-9.-]+$/.test(bare) ? bare : null
  }
}

function isTrustedSurfaceHost(host: string | null | undefined): boolean {
  if (!host) return false
  const h = host.toLowerCase()
  // leading-dot suffix keeps lookalikes ("evil-space-z.ai", "space-z.ai.evil.example") out
  return trustedOriginSuffixes().some((s) => h === s.slice(1) || h.endsWith(s))
}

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

  // trusted viewer surfaces (IM chat preview proxies) bypass the gate —
  // checked on all three headers so it holds no matter how the preview
  // proxy forwards Host/Referer/Origin
  if (
    isTrustedSurfaceHost(hostOf(originHeader)) ||
    isTrustedSurfaceHost(hostOf(refererHeader)) ||
    isTrustedSurfaceHost(reqHost)
  ) {
    return true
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
