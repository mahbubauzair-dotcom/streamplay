import { NextRequest, NextResponse } from "next/server"
import { queryMovies } from "@/lib/zeo"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams
  try {
    const result = queryMovies({
      q: sp.get("q") ?? undefined,
      cat: sp.get("cat") ?? undefined,
      lang: sp.get("lang") ?? undefined,
      year: sp.get("year") ? Number(sp.get("year")) || undefined : undefined,
      sort: sp.get("sort") ?? undefined,
      page: Number(sp.get("page") ?? 1) || 1,
      limit: Number(sp.get("limit") ?? 48) || 48,
    })
    return NextResponse.json(result, {
      headers: {
        // CDN-edge cache: identical catalog queries serve from the edge;
        // stale responses refresh in the background (safe — read-only data)
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600",
      },
    })
  } catch {
    return NextResponse.json({ error: "VOD catalog unavailable" }, { status: 503 })
  }
}
