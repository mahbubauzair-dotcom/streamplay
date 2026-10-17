import "server-only"

import { categoryLabel } from "./seo/site"
import { countryName, normalizeCountryCode } from "./country-names"
import { getEligibleChannels, getMeta } from "./catalog"
import type { ChannelListItem } from "./types"
import type { FacetCategory, FacetCountry, LiveTvFacets } from "./live-tv-types"

const g = globalThis as unknown as { __spLiveTvFacets?: LiveTvFacets }

/**
 * Facets for the /live-tv/ discovery page, computed from the SAME eligible
 * pool the SEO directory publishes (verified + logo + category + name —
 * see getEligibleChannels). Every count is calculated from real catalog
 * data; nothing is hardcoded. Cached per process (the catalog JSON is
 * static per deploy).
 *
 * Countries are aggregated under their normalized ISO code (the catalogue's
 * legacy "UK" rows join "GB" as one United Kingdom entry) and an "INT"
 * bucket holds channels without a country when any exist.
 */
export function buildLiveTvFacets(): LiveTvFacets {
  if (g.__spLiveTvFacets) return g.__spLiveTvFacets

  const pool: ChannelListItem[] = getEligibleChannels()

  // --- categories (only keys that actually occur, real counts, largest first) ---
  const byCat = new Map<string, number>()
  for (const c of pool) {
    for (const k of c.categories) byCat.set(k, (byCat.get(k) ?? 0) + 1)
  }
  const categories: FacetCategory[] = [...byCat.entries()]
    .map(([key, count]) => ({ key, label: categoryLabel(key), count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))

  // --- countries (normalized codes, real counts, alphabetical by name) ---
  const byCountry = new Map<string, number>()
  let noCountry = 0
  for (const c of pool) {
    if (!c.country) {
      noCountry += 1
      continue
    }
    const code = normalizeCountryCode(c.country)
    byCountry.set(code, (byCountry.get(code) ?? 0) + 1)
  }
  const countries: FacetCountry[] = [...byCountry.entries()]
    .map(([code, count]) => ({ code, name: countryName(code), count }))
    .sort((a, b) => a.name.localeCompare(b.name))
  if (noCountry > 0) {
    countries.push({ code: "INT", name: "International", count: noCountry })
  }

  // --- featured: the admin-curated id list from meta.json, restricted to the
  //     eligible pool, meta order preserved. Featured ids that fell out of the
  //     eligible pool are skipped (never surfaced from stale curation). ---
  const byId = new Map(pool.map((c) => [c.id, c]))
  const featured: ChannelListItem[] = (getMeta().featured ?? [])
    .map((id) => byId.get(id))
    .filter((c): c is ChannelListItem => Boolean(c))

  const facets: LiveTvFacets = {
    totalChannels: pool.length,
    categories,
    countries,
    featured,
  }
  g.__spLiveTvFacets = facets
  return facets
}
