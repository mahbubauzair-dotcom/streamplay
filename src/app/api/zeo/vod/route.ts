import { NextRequest, NextResponse } from "next/server"
import { resolveVodStream } from "@/lib/zeo"
import { isAllowedMediaOrigin } from "@/lib/origin"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * VOD relay proxy for the Zeo panel (Xtream Codes).
 *
 * Why it exists:
 *  - the panel answers http:// (mixed-content blocked on https sites)
 *  - stream URLs embed the line credentials — those stay server-side, the
 *    client only ever sends a numeric stream id
 *  - the panel 302-redirects to per-request tokenized URLs on other hosts;
 *    redirects are followed here so tokens never reach the browser
 *  - Range requests are forwarded so mp4/mkv seeking works (verified: the
 *    origin answers 206 with Content-Range after the redirect chain)
 *
 * Concurrency: each line allows 1 simultaneous stream, so requests are
 * assigned to a line by stable hash of the stream id and fail over to the
 * other line when a request is rejected.
 */

const EXT_CONTENT_TYPE: Record<string, string> = {
  mp4: "video/mp4",
  m4v: "video/mp4",
  mkv: "video/x-matroska",
  avi: "video/x-msvideo",
  ts: "video/mp2t",
}

interface Line {
  user: string
  pass: string
}

function configuredLines(): Line[] {
  const lines: Line[] = []
  const u1 = process.env.ZEO_USERNAME
  const p1 = process.env.ZEO_PASSWORD
  if (u1 && p1) lines.push({ user: u1, pass: p1 })
  const u2 = process.env.ZEO_USERNAME_2
  const p2 = process.env.ZEO_PASSWORD_2
  if (u2 && p2) lines.push({ user: u2, pass: p2 })
  return lines
}

function upstreamUrl(server: string, kind: "movie" | "ep", id: number, ext: string, line: Line): string {
  const segment = kind === "movie" ? "movie" : "series"
  return `${server.replace(/\/+$/, "")}/${segment}/${line.user}/${line.pass}/${id}.${ext}`
}

export async function GET(req: NextRequest) {
  // Same-origin gate: browser-based clones/hotlinkers are rejected before any
  // upstream work (see src/lib/origin.ts for the threat model).
  if (!isAllowedMediaOrigin(req.headers.get("origin"), req.headers.get("referer"), req.headers.get("host"))) {
    return NextResponse.json(
      { error: "Cross-origin streaming is not allowed" },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    )
  }

  const sp = req.nextUrl.searchParams
  const kind = sp.get("kind") === "ep" ? "ep" : sp.get("kind") === "movie" ? "movie" : null
  const id = Number(sp.get("id"))

  if (!kind || !Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Invalid kind/id" }, { status: 400 })
  }

  let ext: string
  try {
    const row = resolveVodStream(kind, id)
    if (!row) return NextResponse.json({ error: "Stream not found" }, { status: 404 })
    ext = row.ext
  } catch {
    return NextResponse.json({ error: "VOD catalog unavailable" }, { status: 503 })
  }
  if (!EXT_CONTENT_TYPE[ext]) return NextResponse.json({ error: "Unsupported format" }, { status: 415 })

  const server = process.env.ZEO_SERVER
  const lines = configuredLines()
  if (!server || lines.length === 0) {
    return NextResponse.json({ error: "VOD relay not configured" }, { status: 503 })
  }

  // stable line assignment: spread concurrent plays across lines, keep the
  // same id on the same line so retries/seeks stay consistent
  const primary = id % lines.length
  const ordered = [...lines.slice(primary), ...lines.slice(0, primary)]

  const range = req.headers.get("range")
  const upstreamHeaders: Record<string, string> = {
    // generic browser UA — the panel redirects based on credentials, not UA
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
    Accept: "*/*",
  }
  if (range) upstreamHeaders.Range = range

  let upstream: Response | null = null
  for (const line of ordered) {
    const controller = new AbortController()
    const onClientAbort = () => controller.abort()
    req.signal.addEventListener("abort", onClientAbort)
    const timer = setTimeout(() => controller.abort(), 20_000) // connect budget only
    try {
      const res = await fetch(upstreamUrl(server, kind, id, ext, line), {
        headers: upstreamHeaders,
        redirect: "follow",
        signal: controller.signal,
        cache: "no-store",
      })
      if (res.ok || res.status === 206) {
        upstream = res
        break
      }
      // consumed failure — free the socket and try the next line
      await res.body?.cancel().catch(() => {})
    } catch {
      /* connect timeout / network error — next line */
    } finally {
      clearTimeout(timer)
      req.signal.removeEventListener("abort", onClientAbort)
    }
  }

  if (!upstream) {
    return NextResponse.json({ error: "Upstream unavailable" }, { status: 502 })
  }

  const outHeaders = new Headers()
  const upstreamCt = upstream.headers.get("content-type") ?? ""
  const ct =
    upstreamCt.startsWith("video/") || upstreamCt === "application/octet-stream"
      ? upstreamCt
      : EXT_CONTENT_TYPE[ext]
  outHeaders.set("Content-Type", ct)
  outHeaders.set("Accept-Ranges", upstream.headers.get("accept-ranges") ?? "bytes")
  outHeaders.set("Cache-Control", "no-store")
  outHeaders.set("Access-Control-Allow-Origin", "*")
  const len = upstream.headers.get("content-length")
  if (len) outHeaders.set("Content-Length", len)
  const cr = upstream.headers.get("content-range")
  if (cr) outHeaders.set("Content-Range", cr)

  // keep aborting upstream if the client navigates away mid-stream
  req.signal.addEventListener("abort", () => {
    upstream?.body?.cancel().catch(() => {})
  })

  return new NextResponse(upstream.body, { status: upstream.status, headers: outHeaders })
}
