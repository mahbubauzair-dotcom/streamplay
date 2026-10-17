// Shared types for the StreamPlay catalog (client + server)

export interface Source {
  /** upstream stream url */
  u: string
  /** 1 = must be relayed through proxy (http, needs UA/referrer); 0 = https direct-first */
  p: 0 | 1
  /** advertised quality, e.g. "1080p" */
  q?: string
  /** required user-agent */
  ua?: string
  /** required referrer */
  rf?: string
  /** labels: not247 | geo */
  t?: string[]
}

export interface ChannelListItem {
  id: string
  name: string
  country: string | null
  categories: string[]
  logo: string | null
  quality: string | null
  verified: 0 | 1
  score: number
  /** number of available sources */
  nsrc: number
  /** 1 = manifest probe confirmed this channel working (see data/channel_health.json) */
  health?: 1
}

export interface ChannelFull extends ChannelListItem {
  sources: Source[]
}

export interface CountryMeta {
  code: string
  name: string
  flag: string
  count: number
}

export interface CategoryMeta {
  id: string
  name: string
  description: string
  count: number
}

export interface CatalogMeta {
  countries: CountryMeta[]
  categories: CategoryMeta[]
  /** language facet (ISO-639-3 → name + count), added by scripts/enrich_languages.py */
  languages?: LanguageMeta[]
  featured: string[]
  stats: {
    channels: number
    verified: number
    withLogo: number
    streams: number
    https: number
    countries: number
    categories: number
    /** channels whose manifest was confirmed working at the last probe run */
    healthy?: number
    /** ISO date of the last probe run */
    healthyCheckedAt?: string
  }
  generatedAt: string
  /** Logo hostnames present in the catalog (used by the logo proxy allow-list). */
  logoHosts?: string[]
}

export interface ChannelPage {
  items: ChannelListItem[]
  total: number
  page: number
  limit: number
}

export type SortKey = "relevance" | "name" | "shuffle" | "country" | "category"

export interface BrowseParams {
  q?: string
  country?: string
  category?: string
  /** ISO-639-3 language code facet (see data/meta.json languages) */
  lang?: string
  /** resolution bucket facet: 4k | 1080p | 720p | sd */
  quality?: string
  sort?: SortKey
  page?: number
  limit?: number
  verified?: boolean
  /** restrict to the verified+logo+category pool the Live TV directory publishes */
  eligible?: boolean
  /** admin only — include temporarily-unlisted channels in results */
  includeHidden?: boolean
}

export interface LanguageMeta {
  code: string
  name: string
  count: number
}
