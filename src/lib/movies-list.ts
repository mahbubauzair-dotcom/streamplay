import "server-only"
import { queryPublicMovies, movieFacets, type MovieFacets } from "@/lib/zeo"
import { buildRegistry } from "@/lib/seo/registry"

/**
 * Server-side movie list assembly shared by the /movies/ SSR page and the
 * /api/catalog/movies route. Uses the eligible public pool
 * (lib/zeo.queryPublicMovies — the same movies that have real SEO registry
 * entries) and attaches detailUrl ONLY when a real public detail page
 * exists (existing /movies/<slug>-<id>/ routes). No fields are invented.
 */

export interface MovieListItem {
  id: number
  title: string
  year: number | null
  category: string
  lang: string | null
  quality: string | null
  poster: string | null
  detailUrl: string | null
  appUrl: string
}

export type { MovieFacets }

export function listMovies(params: {
  q?: string
  cat?: string
  lang?: string
  year?: number
  /** "title" (A–Z, default) | "year" (newest first) */
  sort?: "title" | "year"
  page?: number
  limit?: number
}): { items: MovieListItem[]; total: number; page: number; limit: number } {
  const result = queryPublicMovies({
    q: params.q,
    cat: params.cat,
    lang: params.lang,
    year: params.year,
    sort: params.sort === "year" ? "newest" : params.sort === "title" ? "az" : undefined,
    page: params.page,
    limit: params.limit,
  })

  // movieId -> existing public detail route (real pages only; registry is cached)
  const detailByMovieId = new Map<number, string>()
  for (const e of buildRegistry().movies) {
    if (e.movieId != null && !detailByMovieId.has(e.movieId)) detailByMovieId.set(e.movieId, e.url)
  }

  const items: MovieListItem[] = result.items.map((m) => ({
    id: m.id,
    title: m.name,
    year: m.year,
    category: m.cat,
    lang: m.lang,
    quality: m.quality,
    poster: m.logo ? `/api/logo-proxy?u=${encodeURIComponent(m.logo)}` : null,
    detailUrl: detailByMovieId.get(m.id) ?? null,
    appUrl: `/#/movie/${m.id}`,
  }))

  return { items, total: result.total, page: result.page, limit: result.limit }
}

export { movieFacets }
