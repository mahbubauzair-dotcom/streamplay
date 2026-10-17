// Shared facet types for the Live TV discovery page — plain serializable
// shapes passed from the server component into the client island.
// No server-only imports here so client components can import the types.

import type { ChannelListItem } from "./types"

export interface FacetCategory {
  /** catalog category key (lowercase id, e.g. "news") — also the URL param value */
  key: string
  /** display label (e.g. "News") */
  label: string
  /** real channel count within the eligible pool */
  count: number
}

export interface FacetCountry {
  /** facet code used in URLs and queries ("INT" = international/no country) */
  code: string
  /** English display name resolved from the ISO code */
  name: string
  /** real channel count within the eligible pool */
  count: number
}

export interface LiveTvFacets {
  /** eligible pool size (= "All" category count) */
  totalChannels: number
  categories: FacetCategory[]
  countries: FacetCountry[]
  /** admin-curated featured channels (data/meta.json "featured") ∩ eligible pool */
  featured: ChannelListItem[]
}
