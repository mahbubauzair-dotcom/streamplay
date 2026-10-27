import { NextRequest, NextResponse } from "next/server"
import { listSeries, seriesEpisodesTotal, seriesFacets } from "@/lib/series-list"

export const dynamic = "force-dynamic"

/**
 * Real series-catalogue API for the /webseries/ discovery page.
 * Backed exclusively by the existing read-only zeo dataset (lib/series-list).
 * Detail URLs only for series with real public detail pages; season counts
 * come from the episodes table; no country field is ever returned (dataset
 * carries none). `facets=1` serves the pool-wide facet counts (they do not
 * change with filtering). `episodesTotal` = episode rows reachable through
 * this exact pool — the homepage "Series Episodes" stat reads it so the
 * card can never disagree with what /webseries actually exposes.
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams

  const sortParam = sp.get("sort")
  const sort = sortParam === "year" ? ("year" as const) : ("title" as const)

  const yearParam = Number(sp.get("year"))
  const year = Number.isInteger(yearParam) && yearParam > 1800 ? yearParam : undefined

  const seasonsParam = Number(sp.get("seasons"))
  const seasons = Number.isInteger(seasonsParam) && seasonsParam > 0 ? seasonsParam : undefined

  // the public URL contract uses the design's names (?language=&year=);
  // lang accepted as an alias
  const result = listSeries({
    q: sp.get("q")?.trim() || undefined,
    language: sp.get("language")?.trim() || sp.get("lang")?.trim() || undefined,
    year,
    seasons,
    sort,
    page: Number(sp.get("page")) || 1,
    limit: Math.min(120, Number(sp.get("limit")) || 12),
  })

  const facets = sp.get("facets") === "1" ? seriesFacets() : undefined
  const episodesTotal = seriesEpisodesTotal()

  return NextResponse.json(
    { ...result, episodesTotal, facets },
    {
      headers: {
        // catalogue rows change only when the dataset is rebuilt, so a short
        // edge TTL is safe and absorbs browsing traffic spikes
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=600",
      },
    }
  )
}
