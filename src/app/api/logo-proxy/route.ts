import { NextRequest, NextResponse } from "next/server"
import { getLogoHosts } from "@/lib/catalog"
import { getVodLogoHosts } from "@/lib/zeo"
import { isAllowedMediaOrigin } from "@/lib/origin"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

/**
 * Cached logo/poster relay.
 * Some image CDNs (imgur, wikimedia, TMDB…) throttle or hotlink-block
 * browser requests. This route fetches once per image server-side, caches
 * it in memory, and serves it with long-lived cache headers. Hosts are
 * restricted to a fixed allowlist derived from the LOCAL datasets only
 * (live-channel logo hosts + VOD movie/series poster hosts) — never from
 * request input, so this is not an open proxy.
 */

interface CacheEntry {
  buf: ArrayBuffer
  type: string
  ts: number
}

const TTL_MS = 60 * 60 * 1000
const MAX_ENTRIES = 800

const globalForLogos = globalThis as unknown as {
  __streamPlayLogoCache?: Map<string, CacheEntry>
}
const cache: Map<string, CacheEntry> =
  globalForLogos.__streamPlayLogoCache ?? new Map()
globalForLogos.__streamPlayLogoCache = cache

function cachePut(url: string, entry: CacheEntry) {
  if (cache.size >= MAX_ENTRIES) {
    // evict oldest
    const oldest = cache.keys().next().value
    if (oldest) cache.delete(oldest)
  }
  cache.set(url, entry)
}

export async function GET(req: NextRequest) {
  // Same-origin gate — same relay-protection model as the stream proxies
  // (posters are public, but a clone must not freeload on our bandwidth).
  if (!isAllowedMediaOrigin(req.headers.get("origin"), req.headers.get("referer"), req.headers.get("host"))) {
    return NextResponse.json({ error: "Cross-origin use is not allowed" }, { status: 403 })
  }
  const raw = req.nextUrl.searchParams.get("u") ?? ""
  let target: URL
  try {
    target = new URL(raw)
  } catch {
    return NextResponse.json({ error: "Invalid url" }, { status: 400 })
  }
  if (target.protocol !== "https:" && target.protocol !== "http:") {
    return NextResponse.json({ error: "Unsupported protocol" }, { status: 400 })
  }
  if (!getLogoHosts().has(target.hostname) && !getVodLogoHosts().has(target.hostname)) {
    return NextResponse.json({ error: "Host not allowed" }, { status: 403 })
  }

  const hit = cache.get(target.toString())
  if (hit && Date.now() - hit.ts < TTL_MS) {
    return new NextResponse(hit.buf, {
      headers: {
        "Content-Type": hit.type,
        "Cache-Control": "public, max-age=86400, immutable",
      },
    })
  }

  let upstream: Response
  try {
    upstream = await fetch(target.toString(), {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
        Accept: "image/avif,image/webp,image/png,image/jpeg,image/*,*/*;q=0.8",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(12_000),
      cache: "no-store",
    })
  } catch {
    return NextResponse.json({ error: "Upstream fetch failed" }, { status: 502 })
  }

  const type = upstream.headers.get("content-type") ?? ""
  if (!upstream.ok || !type.startsWith("image/")) {
    return NextResponse.json({ error: "Not an image" }, { status: 502 })
  }
  const buf = await upstream.arrayBuffer()
  if (buf.byteLength > 3_000_000) {
    return NextResponse.json({ error: "Image too large" }, { status: 502 })
  }
  cachePut(target.toString(), { buf, type, ts: Date.now() })

  return new NextResponse(buf, {
    headers: {
      "Content-Type": type,
      "Cache-Control": "public, max-age=86400, immutable",
    },
  })
}
