import { NextRequest, NextResponse } from "next/server"
import { isAllowedProxyHost, resolveProxyHeaders } from "@/lib/catalog"
import {
  desanitizeXtreamUrl,
  isXtreamPublicHost,
  resolveXtreamUpstream,
  sanitizeXtreamUrl,
  toPublicXtreamUrl,
} from "@/lib/xtream"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

/**
 * HLS relay proxy.
 *
 * Why it exists:
 *  - http:// streams are blocked by browsers on an https site (mixed content)
 *  - some sources require a specific User-Agent / Referer (impossible from the browser)
 *  - some https origins lack CORS headers
 *
 * The proxy rewrites manifests so every child playlist / segment / key request
 * flows back through this route, while target hosts are restricted to the
 * channel dataset allowlist.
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

/**
 * Map an upstream (post-redirect) absolute url back into client-safe space.
 * Xtream upstreams embed the line credentials in the path — they must never
 * reach the browser, so prefer the synthetic-host mapping and fall back to
 * marker-sanitizing the credentials out of the raw url.
 */
function mapXtreamUrl(ch: string, abs: string): string {
  const pub = toPublicXtreamUrl(abs)
  if (pub) return proxyUrl(ch, pub)
  return proxyUrl(ch, sanitizeXtreamUrl(abs))
}

export async function GET(req: NextRequest) {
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

  // --- Xtream bridge: synthetic catalog urls + sanitized child urls --------
  // The catalog references http://xtream.live.internal/live/<id>.m3u8 and
  // rewritten manifests may reference marker-sanitized child urls; both are
  // resolved to the real upstream here, server-side, before any fetch.
  let upstreamUrlStr = rawUrl
  let isXtream = false
  if (isXtreamPublicHost(target.hostname)) {
    const real = resolveXtreamUpstream(rawUrl)
    if (!real) {
      return NextResponse.json({ error: "IPTV source not configured" }, { status: 502 })
    }
    upstreamUrlStr = real
    isXtream = true
  } else {
    const desanitized = desanitizeXtreamUrl(rawUrl)
    if (desanitized) {
      try {
        target = new URL(desanitized)
        upstreamUrlStr = desanitized
        isXtream = true
      } catch {
        return NextResponse.json({ error: "Invalid url" }, { status: 400 })
      }
    }
  }

  if (!ch || (!isXtream && !isAllowedProxyHost(target.hostname))) {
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
    upstream = await fetch(upstreamUrlStr, {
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
  const finalUrl = upstream.url || upstreamUrlStr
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
    const rewritten = isXtream
      ? rewriteManifest(text, finalUrl, ch, (abs) => mapXtreamUrl(ch, abs))
      : rewriteManifest(text, finalUrl, ch)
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
