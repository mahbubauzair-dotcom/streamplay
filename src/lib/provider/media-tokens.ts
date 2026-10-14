import "server-only"
import crypto from "crypto"
import { getProviderConfig, PROVIDER_INTERNAL_HOST } from "./config"
import { assertSafeUpstreamUrl } from "./upstream"

/**
 * Signed media tokens for provider child URLs (media playlists, segments,
 * encryption keys, sub-playlists).
 *
 * Manifest child URLs point at the provider's per-stream auth nodes. Instead
 * of exposing those node URLs (which embed opaque session tokens) to the
 * client, they are packed into HMAC-signed tokens on the synthetic host:
 *
 *     http://sp-pool.internal/via/<b64url(realUrl)>.<iat36>.<hmac>
 *
 * The browser only ever talks to /api/stream-proxy; the proxy refuses to
 * unpack anything it did not sign itself, enforces a bounded age (session
 * expiry), and re-validates the unpacked URL against the SSRF guard.
 *
 * The signing key comes from STREAMPLAY_MEDIA_KEY. When it is not set, a
 * stable key is derived from the provider configuration (never the raw
 * credentials themselves) so the relay still works — setting an explicit
 * random key is recommended and what the deploy does.
 */

const MAX_TOKEN_AGE_SEC = 6 * 3600 // segments/keys keep working through a long session
const MAX_URL_LEN = 3_000

function deriveKey(): string {
  const explicit = (process.env.STREAMPLAY_MEDIA_KEY ?? "").trim()
  if (explicit) return explicit
  const cfg = getProviderConfig()
  return crypto
    .createHash("sha256")
    .update(`sp-pool|${cfg.baseUrl}|${cfg.lines.map((l) => l.id).join(",")}`)
    .digest("hex")
}

function sign(payload: string, key: string): string {
  return crypto.createHmac("sha256", key).update(payload).digest("base64url").slice(0, 22)
}

function timingSafeEq(a: string, b: string): boolean {
  const ab = Buffer.from(a)
  const bb = Buffer.from(b)
  if (ab.length !== bb.length) return false
  return crypto.timingSafeEqual(ab, bb)
}

/** Pack an upstream child URL into a signed synthetic URL. */
export function packMediaUrl(realUrl: string, now = Date.now()): string | null {
  if (realUrl.length > MAX_URL_LEN) return null
  const safe = assertSafeUpstreamUrl(realUrl)
  if (!safe.ok) return null
  const iatSec = Math.floor(now / 1000)
  const payload = `${Buffer.from(realUrl).toString("base64url")}.${iatSec.toString(36)}`
  return `http://${PROVIDER_INTERNAL_HOST}/via/${payload}.${sign(payload, deriveKey())}`
}

/** Unpack + verify a signed token. Returns null on any mismatch or expiry. */
export function unpackMediaUrl(token: string, now = Date.now()): string | null {
  const parts = token.split(".")
  if (parts.length !== 3) return null
  const [payloadB64, iat36, sig] = parts
  const payload = `${payloadB64}.${iat36}`
  if (!timingSafeEq(sig, sign(payload, deriveKey()))) return null
  const iat = parseInt(iat36, 36)
  if (!Number.isFinite(iat)) return null
  if (now / 1000 - iat > MAX_TOKEN_AGE_SEC) return null
  if (iat - now / 1000 > 300) return null // clock-skew guard (no future tokens)
  let real: string
  try {
    real = Buffer.from(payloadB64, "base64url").toString("utf-8")
  } catch {
    return null
  }
  const safe = assertSafeUpstreamUrl(real)
  if (!safe.ok) return null
  return real
}

/** Detect a /via/ token path on either synthetic host. */
export function parseViaToken(publicUrl: string): string | null {
  const escaped = PROVIDER_INTERNAL_HOST.replace(/\./g, "\\.")
  const m = publicUrl.match(new RegExp(`^https?://(?:${escaped}|xtream\\.live\\.internal)/via/([^/]+?)(?:\\?.*)?$`, "i"))
  return m ? m[1] : null
}

/** Test hook — accept an externally supplied key (pool tests). */
export function mediaKeyForTests(): string {
  return deriveKey()
}
