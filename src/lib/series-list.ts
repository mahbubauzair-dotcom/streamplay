import "server-only"
import {
  findPublicSeriesByTitle,
  poolEpisodesTotal,
  queryPublicSeries,
  seriesFacets,
  type PublicSeriesRow,
  type SeriesFacets,
} from "@/lib/zeo"
import { buildRegistry } from "@/lib/seo/registry"

/**
 * Server-side series list assembly shared by the /webseries/ SSR page and
 * the /api/catalog/series route. Uses the eligible public pool
 * (lib/zeo.queryPublicSeries — the full eps>0 library, see lib/zeo.ts) and
 * attaches detailUrl ONLY when a real public detail page exists (existing
 * /webseries/<slug>-<id>/ routes). No fields are invented: season counts
 * come from the real episodes table, and series without episode rows simply
 * omit the season label.
 */

export interface SeriesListItem {
  id: number
  title: string
  year: number | null
  /** real season count (episodes table); null when the catalogue has no episode rows */
  seasons: number | null
  eps: number
  poster: string | null
  detailUrl: string | null
  appUrl: string
}

export type { SeriesFacets }

function detailUrlMap(): Map<number, string> {
  const map = new Map<number, string>()
  for (const e of buildRegistry().series) {
    if (e.seriesId != null && !map.has(e.seriesId)) map.set(e.seriesId, e.url)
  }
  return map
}

export function listSeries(params: {
  q?: string
  language?: string
  year?: number
  seasons?: number
  /** "title" (A–Z, default) | "year" (newest first) */
  sort?: "title" | "year"
  page?: number
  limit?: number
}): { items: SeriesListItem[]; total: number; page: number; limit: number } {
  const result = queryPublicSeries({
    q: params.q,
    lang: params.language,
    year: params.year,
    seasons: params.seasons,
    sort: params.sort,
    page: params.page,
    limit: params.limit,
  })

  // seriesId -> existing public detail route (real pages only; registry cached)
  const detailBySeriesId = detailUrlMap()

  const items: SeriesListItem[] = result.items.map((s) => ({
    id: s.id,
    title: s.name,
    year: s.year,
    seasons: s.seasons,
    eps: s.eps,
    poster: s.logo ? `/api/logo-proxy?u=${encodeURIComponent(s.logo)}` : null,
    detailUrl: detailBySeriesId.get(s.id) ?? null,
    appUrl: `/#/show/${s.id}`,
  }))

  return { items, total: result.total, page: result.page, limit: result.limit }
}

export { seriesFacets, poolEpisodesTotal as seriesEpisodesTotal }

// ---------- hero spotlight ----------

export interface SpotlightSlide {
  src: string
  width: number
  height: number
  alt: string
  title: string
  /** real /webseries/<slug>-<id>/ route when the artwork title is a real catalogue series */
  detailUrl: string | null
}

/**
 * Owner-supplied spotlight artwork, extracted from the reference design into
 * local public assets. The crop removes the captured website chrome around
 * each artwork (white headers, scrollbars, out-of-frame buttons) so only the
 * finished artwork shows. Offers/buttons visible INSIDE the images are part
 * of the artwork only and are never rendered as interactive controls.
 */
const SPOTLIGHT_ART = [
  { src: "/images/webseries/hero-1.jpg", width: 736, height: 402, alt: "Carrie promotional artwork." },
  { src: "/images/webseries/hero-2.jpg", width: 736, height: 420, alt: "The Traitors (Telugu) promotional artwork." },
  { src: "/images/webseries/hero-3.jpg", width: 1256, height: 550, alt: "Lanterns promotional artwork." },
  { src: "/images/webseries/hero-4.jpg", width: 1198, height: 512, alt: "WAR promotional artwork." },
] as const

/**
 * Resolve the spotlight artwork titles against the REAL catalogue. A slide
 * carries a detail URL only when a series with exactly that name exists in
 * the eligible pool AND has a real registry detail page; titles that do not
 * match the catalogue stay label-only — never linked, never invented.
 */
export function spotlightSlides(titles: readonly string[]): SpotlightSlide[] {
  const detailBySeriesId = detailUrlMap()
  return SPOTLIGHT_ART.map((art, i) => {
    const title = titles[i] ?? `Spotlight ${i + 1}`
    const row: PublicSeriesRow | null = findPublicSeriesByTitle(title)
    return { ...art, title, detailUrl: row ? (detailBySeriesId.get(row.id) ?? null) : null }
  })
}
