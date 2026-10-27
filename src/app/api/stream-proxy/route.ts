import { NextRequest, NextResponse } from "next/server"
import { isAllowedProxyHost, resolveProxyHeaders } from "@/lib/catalog"
import { isAllowedMediaOrigin } from "@/lib/origin"
import {
  fetchLiveManifest,
  fetchWithHops,
  isProviderPublicHost,
  parseSyntheticUrl,
} from "@/lib/provider/upstream"
import { packMediaUrl, parseViaToken, unpackMediaUrl } from "@/lib/provider/media-tokens"
import { renewLeasesForStream, type FailureCategory } from "@/lib/provider/pool"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

/**
 * HLS relay proxy.
 *
 * Two independent branches:
 *
 * 1) PUBLIC SOURCES (iptv-org / Free-TV catalog): `u=` urls validated against
 *    the dataset allowlist; UA/Referer fixes; manifest rewriting. Unchanged
 *    behavior.
 *
 * 2) PROVIDER POOL (`sp-pool.internal` synthetic space — the seven
 *    administrator-authorized lines):
 *      - /live/<stream_id>.m3u8  → resolved server-side to the real upstream
 *        with credentials injected from env, fetched through the panel
 *        balancer with bounded line failover, manifest rewritten back into
 *        synthetic space via signed /via/ tokens.
 *      - /via/<token>            → HMAC-verified, age-bounded, SSRF-guarded
 *        relay of the child playlist / segment / key the token packs.
 *
 * Provider credentials never appear in any client-visible URL, response,
 * dataset, or log. Error responses carry a sanitized machine category so the
 * player can show ordinary-language messages.
 */

function proxyUrl(channelId: string, target: string): string {
  return `/api/stream-proxy?ch=${encodeURIComponent(channelId)}&u=${encodeURIComponent(target)}`
}

function resolveRelative(base: string, rel: string): string | null {
  try {
    return new URL(rel, base).toString()
  } catch {
    return null
  }
}

function rewriteManifest(
  text: string,
  baseUrl: string,
  ch: string,
  mapUrl?: (abs: string) => string
): string {
  const lines = text.split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const trimmed = line.trim()
    if (!trimmed) continue
    if (trimmed.startsWith("#")) {
      // Rewrite URI="..." (EXT-X-KEY, EXT-X-MAP, EXT-X-MEDIA, EXT-X-SESSION-KEY, ...)
      // and xlink:href="..." attributes.
      lines[i] = line.replace(
        /(?:(URI)|(XLINK:HREF)|(HREF))\s*=\s*"([^"]*)"/gi,
        (match, _uri, _xlink, _href, rawUri: string) => {
          if (!rawUri || rawUri.startsWith("data:")) return match
          const abs = resolveRelative(baseUrl, rawUri)
          if (!abs) return match
          return match.slice(0, match.indexOf('"') + 1) + (mapUrl ? mapUrl(abs) : proxyUrl(ch, abs)) + '"'
        }
      )
    } else {
      const abs = resolveRelative(baseUrl, trimmed)
      if (abs) lines[i] = mapUrl ? mapUrl(abs) : proxyUrl(ch, abs)
    }
  }
  return lines.join("\n")
}

/** HTTP status for a sanitized failure category. */
function statusForCategory(c: FailureCategory): number {
  switch (c) {
    case "region_locked":
      return 451
    case "content_gone":
      return 404
    case "connections_full":
      return 429
    case "timeout":
      return 504
    default:
      return 502
  }
}

function providerError(category: FailureCategory, detail?: string) {
  return NextResponse.json(
    { error: "provider_playback_failed", category, ...(detail ? { detail } : {}) },
    {
      status: statusForCategory(category),
      headers: {
        "Cache-Control": "no-store",
        "X-Stream-Error-Category": category,
      },
    }
  )
}

// ---------------------------------------------------------------------------
// Provider branch
// ---------------------------------------------------------------------------

async function handleProviderLive(req: NextRequest, ch: string, streamId: string, ext: string) {
  const result = await fetchLiveManifest(ch, streamId, ext)
  if (!result.ok || !result.text) {
    return providerError(result.category ?? "unknown", `line ${result.line ?? "-"} after ${result.attempts.length} attempt(s)`)
  }
  const baseUrl = result.finalUrl ?? ""
  const rewritten = rewriteManifest(result.text, baseUrl, ch, (abs) => {
    const via = packMediaUrl(abs)
    return proxyUrl(ch, via ?? abs)
  })
  return new NextResponse(rewritten, {
    status: 200,
    headers: {
      "Content-Type": result.contentType || "application/vnd.apple.mpegurl",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
      "X-Stream-Line": String(result.line ?? ""),
    },
  })
}

async function handleProviderVia(req: NextRequest, ch: string, token: string) {
  const real = unpackMediaUrl(token)
  if (!real) {
    return NextResponse.json(
      { error: "invalid_media_token" },
      { status: 403, headers: { "Cache-Control": "no-store", "X-Stream-Error-Category": "invalid_token" } }
    )
  }
  // Segment / key / child-playlist fetch — the node session was established by
  // the manifest request, so no line selection happens here. Renew the lease
  // so an actively-watched stream never looks stale.
  if (ch) renewLeasesForStream(ch)

  const maybeManifest = /\.m3u8?(\?|$)/i.test(real)
  const range = req.headers.get("range")
  const extra: Record<string, string> = {}
  if (range && !maybeManifest) extra.Range = range

  const { res, finalUrl, errorCategory } = await fetchWithHops(real, 12_000, extra, req.signal)

  if (errorCategory || !res) {
    // Client disconnects are normal churn, not provider faults — stay quiet.
    if (req.signal.aborted) return new NextResponse(null, { status: 499 })
    return providerError(errorCategory ?? "unknown")
  }

  const contentType = res.headers.get("content-type") ?? ""
  if (maybeManifest || contentType.includes("mpegurl") || contentType.includes("/m3u")) {
    let text: string
    try {
      text = await res.text()
    } catch {
      return providerError("upstream_error")
    }
    if (!res.ok) return providerError(res.status === 404 ? "content_gone" : "upstream_error")
    const rewritten = rewriteManifest(text, res.url || finalUrl || real, ch, (abs) => {
      const via = packMediaUrl(abs)
      return proxyUrl(ch, via ?? abs)
    })
    return new NextResponse(rewritten, {
      status: 200,
      headers: {
        "Content-Type": contentType || "application/vnd.apple.mpegurl",
        "Cache-Control": "no-store",
        "Access-Control-Allow-Origin": "*",
      },
    })
  }

  const outHeaders = new Headers()
  outHeaders.set("Content-Type", contentType || "video/mp2t")
  outHeaders.set("Cache-Control", "no-store")
  outHeaders.set("Access-Control-Allow-Origin", "*")
  const len = res.headers.get("content-length")
  if (len) outHeaders.set("Content-Length", len)
  const cr = res.headers.get("content-range")
  if (cr) outHeaders.set("Content-Range", cr)
  outHeaders.set("Accept-Ranges", res.headers.get("accept-ranges") ?? "bytes")
  return new NextResponse(res.body, { status: res.status, headers: outHeaders })
}

// ---------------------------------------------------------------------------
// Route handler
// ---------------------------------------------------------------------------

export async function GET(req: NextRequest) {
  // Same-origin gate — blocks browser-based clones from hotlinking the relay
  // (provider credentials stay server-side regardless; this protects the
  // relay itself and our line capacity). See src/lib/origin.ts.
  if (!isAllowedMediaOrigin(req.headers.get("origin"), req.headers.get("referer"), req.headers.get("host"))) {
    return NextResponse.json(
      { error: "Cross-origin streaming is not allowed" },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    )
  }

  const sp = req.nextUrl.searchParams
  const ch = sp.get("ch") ?? ""
  const rawUrl = sp.get("u") ?? ""

  let target: URL
  try {
    target = new URL(rawUrl)
  } catch {
    return NextResponse.json({ error: "Invalid url" }, { status: 400 })
  }
  if (target.protocol !== "https:" && target.protocol !== "http:") {
    return NextResponse.json({ error: "Unsupported protocol" }, { status: 400 })
  }

  // --- Provider pool branch (synthetic space; credentials stay server-side)
  if (isProviderPublicHost(target.hostname)) {
    const synthetic = parseSyntheticUrl(rawUrl)
    if (synthetic) {
      if (!ch) return NextResponse.json({ error: "Missing channel" }, { status: 400 })
      return handleProviderLive(req, ch, synthetic.streamId, synthetic.ext)
    }
    const via = parseViaToken(rawUrl)
    if (via) return handleProviderVia(req, ch, via)
    return NextResponse.json({ error: "Unknown synthetic path" }, { status: 404 })
  }

  // --- Public sources branch (unchanged behavior) -------------------------
  if (!ch || !isAllowedProxyHost(target.hostname)) {
    return NextResponse.json({ error: "Host not allowed" }, { status: 403 })
  }

  const headers = resolveProxyHeaders(ch, rawUrl)
  // Extension-only detection is unreliable (shorteners, extension-less manifests);
  // content-type after redirect-following is the robust signal.
  const maybeManifest = /\.m3u8?(\?|$)/i.test(target.pathname)

  const upstreamHeaders: Record<string, string> = {
    "User-Agent":
      headers.ua ??
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
    Accept: "*/*",
  }
  if (headers.rf) upstreamHeaders.Referer = headers.rf
  const range = req.headers.get("range")
  if (range && !maybeManifest) upstreamHeaders.Range = range

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), maybeManifest ? 15_000 : 30_000)
  req.signal.addEventListener("abort", () => controller.abort())

  let upstream: Response
  try {
    upstream = await fetch(rawUrl, {
      headers: upstreamHeaders,
      redirect: "follow",
      signal: controller.signal,
      cache: "no-store",
    })
  } catch {
    clearTimeout(timeout)
    return NextResponse.json({ error: "Upstream fetch failed" }, { status: 502 })
  }
  clearTimeout(timeout)

  const contentType = upstream.headers.get("content-type") ?? ""
  // Final URL after redirects — the correct base for resolving relative URIs.
  const finalUrl = upstream.url || rawUrl
  const isManifest =
    maybeManifest || contentType.includes("mpegurl") || contentType.includes("/m3u")

  // Manifest: rewrite URIs then return as text
  if (isManifest) {
    let text: string
    try {
      text = await upstream.text()
    } catch {
      return NextResponse.json({ error: "Manifest read failed" }, { status: 502 })
    }
    if (!upstream.ok && text.trim().length === 0) {
      return NextResponse.json(
        { error: `Upstream ${upstream.status}` },
        { status: upstream.status === 404 ? 404 : 502 }
      )
    }
    const rewritten = rewriteManifest(text, finalUrl, ch)
    return new NextResponse(rewritten, {
      status: upstream.status,
      headers: {
        "Content-Type": contentType || "application/vnd.apple.mpegurl",
        "Cache-Control": "no-store",
        "Access-Control-Allow-Origin": "*",
      },
    })
  }

  // Segments / keys / other media: stream bytes through
  const outHeaders = new Headers()
  outHeaders.set("Content-Type", contentType || "video/mp2t")
  outHeaders.set("Cache-Control", "no-store")
  outHeaders.set("Access-Control-Allow-Origin", "*")
  const len = upstream.headers.get("content-length")
  if (len) outHeaders.set("Content-Length", len)
  const cr = upstream.headers.get("content-range")
  if (cr) outHeaders.set("Content-Range", cr)
  outHeaders.set("Accept-Ranges", upstream.headers.get("accept-ranges") ?? "bytes")

  return new NextResponse(upstream.body, {
    status: upstream.status,
    headers: outHeaders,
  })
}
