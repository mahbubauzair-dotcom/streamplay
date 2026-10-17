import { NextRequest, NextResponse } from "next/server"
import { listMovies, movieFacets } from "@/lib/movies-list"

export const dynamic = "force-dynamic"

/**
 * Real movie-catalogue API for the /movies/ discovery page.
 * Backed exclusively by the existing read-only zeo dataset (lib/movies-list).
 * Detail URLs only for movies with real public detail pages; no country
 * field is ever returned (dataset carries none). `facets=1` serves the
 * pool-wide facet counts (they do not change with filtering).
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams

  const sortParam = sp.get("sort")
  const sort = sortParam === "year" ? ("year" as const) : ("title" as const)

  const yearParam = Number(sp.get("year"))
  const year = Number.isInteger(yearParam) && yearParam > 1800 ? yearParam : undefined

  // the public URL contract uses the design's names (?genre=&language=);
  // cat/lang accepted as aliases
  const result = listMovies({
    q: sp.get("q")?.trim() || undefined,
    cat: sp.get("genre")?.trim() || sp.get("cat")?.trim() || undefined,
    lang: sp.get("language")?.trim() || sp.get("lang")?.trim() || undefined,
    year,
    sort,
    page: Number(sp.get("page")) || 1,
    limit: Math.min(120, Number(sp.get("limit")) || 12),
  })

  const facets = sp.get("facets") === "1" ? movieFacets() : undefined

  return NextResponse.json(
    { ...result, facets },
    {
      headers: {
        // catalogue rows change only when the dataset is rebuilt, so a short
        // edge TTL is safe and absorbs browsing traffic spikes
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=600",
      },
    }
  )
}
