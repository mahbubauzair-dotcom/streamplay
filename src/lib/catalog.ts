// Server-side catalog data layer.
// Loads the curated JSON dataset once and serves filtered queries from memory.
import "server-only"
import fs from "fs"
import path from "path"
import { getStreamFlags } from "./stream-flags"
import type { BrowseParams, CatalogMeta, ChannelFull, ChannelListItem, SortKey } from "./types"

interface StoredSource {
  u: string
  p: 0 | 1
  q?: string
  ua?: string
  rf?: string
  t?: string[]
}

interface StoredChannel {
  id: string
  name: string
  country: string | null
  categories: string[]
  logo: string | null
  quality: string | null
  verified: 0 | 1
  score: number
  /** optional language codes (ISO-639-3, max 3) — added by scripts/enrich_languages.py */
  langs?: string[]
  sources: StoredSource[]
}

interface CatalogCache {
  channels: StoredChannel[]
  byId: Map<string, StoredChannel>
  meta: CatalogMeta
  allHosts: Set<string>
  /** ids whose manifest probe confirmed working (data/channel_health.json) */
  healthy: Set<string>
  healthyCheckedAt: string | null
}

const globalForCatalog = globalThis as unknown as { __streamPlayCatalog?: CatalogCache }

function load(): CatalogCache {
  if (globalForCatalog.__streamPlayCatalog) return globalForCatalog.__streamPlayCatalog
  const dataDir = path.join(process.cwd(), "data")
  const channels: StoredChannel[] = JSON.parse(fs.readFileSync(path.join(dataDir, "channels.json"), "utf-8"))
  const meta: CatalogMeta = JSON.parse(fs.readFileSync(path.join(dataDir, "meta.json"), "utf-8"))
  // Optional probe results — absent file simply means no health data is applied.
  let healthy = new Set<string>()
  let healthyCheckedAt: string | null = null
  try {
    const probe = JSON.parse(fs.readFileSync(path.join(dataDir, "channel_health.json"), "utf-8"))
    healthy = new Set(Object.keys(probe.ok ?? {}))
    healthyCheckedAt = probe.generatedAt ? new Date(probe.generatedAt * 1000).toISOString() : null
  } catch {
    /* no health data — fine */
  }
  const byId = new Map<string, StoredChannel>()
  const allHosts = new Set<string>()
  for (const c of channels) {
    byId.set(c.id, c)
    for (const s of c.sources) {
      try {
        allHosts.add(new URL(s.u).hostname)
      } catch {
        /* skip malformed */
      }
    }
  }
  const cache: CatalogCache = { channels, byId, meta, allHosts, healthy, healthyCheckedAt }
  globalForCatalog.__streamPlayCatalog = cache
  return cache
}

function toItem(c: StoredChannel): ChannelListItem {
  const flag = getStreamFlags().get(c.id)
  const staticHealthy = load().healthy.has(c.id)
  // a fresh successful probe extends the healthy set (static JSON + live flags)
  const healthy =
    staticHealthy || (flag?.ok === true && Date.now() - new Date(flag.checkedAt).getTime() < 30 * 86400_000)
  return {
    id: c.id,
    name: c.name,
    country: c.country,
    categories: c.categories,
    logo: c.logo,
    quality: c.quality,
    verified: c.verified,
    score: c.score,
    nsrc: c.sources.length,
    ...(c.langs?.length ? { langs: c.langs } : {}),
    ...(healthy ? { health: 1 as const } : {}),
  }
}

function toFull(c: StoredChannel): ChannelFull {
  return { ...toItem(c), sources: c.sources }
}

function seededShuffle<T>(arr: T[], seed: number): T[] {
  const a = [...arr]
  // mulberry32
  let t = seed >>> 0
  const rand = () => {
    t += 0x6d2b79f5
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function sortKeySeed(sort: SortKey | undefined): number {
  if (sort === "shuffle") {
    // stable per day so rails feel fresh but don't jump on reload
    const d = new Date()
    return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate()
  }
  return 1
}

export function getMeta(): CatalogMeta {
  const { meta, healthy, healthyCheckedAt } = load()
  if (healthy.size > 0) {
    return {
      ...meta,
      stats: { ...meta.stats, healthy: healthy.size, healthyCheckedAt: healthyCheckedAt ?? undefined },
    }
  }
  return meta
}

/** Resolution buckets for the quality facet — derived from the advertised quality. */
export type QualityBucket = "4k" | "1080p" | "720p" | "sd"

export function qualityBucket(q: string | null | undefined): QualityBucket | null {
  if (!q) return null
  if (q === "2160p" || q === "4k") return "4k"
  if (q === "1440p" || q === "1080p" || q === "1080i") return "1080p"
  if (q === "720p") return "720p"
  return "sd"
}

export interface QueryResult {
  items: ChannelListItem[]
  total: number
  page: number
  limit: number
}

/** Eligibility gate shared with the SEO directory (src/lib/seo/registry.ts):
 *  verified + logo + at least one category + sensible name. Channels passing
 *  this gate are the pool published on /live-tv/ and /browse/.
 *  (mirrors registry's CHANNEL_NAME_MIN = 3) */
export function isEligibleChannel(c: StoredChannel): boolean {
  return c.verified === 1 && !!c.logo && c.categories.length > 0 && c.name.trim().length >= 3
}

/** The catalogue records the United Kingdom under both the ISO code "GB" and
 *  the legacy alias "UK" — one real country, two codes. Filtering by "GB"
 *  must match both so the country facet shows a single honest entry. */
const COUNTRY_CODE_ALIASES: Record<string, string[]> = { GB: ["GB", "UK"] }

export function queryChannels(params: BrowseParams): QueryResult {
  const { channels } = load()
  const q = params.q?.trim().toLowerCase()
  const country = params.country
  const category = params.category
  const sort: SortKey = params.sort ?? "relevance"
  const page = Math.max(1, params.page ?? 1)
  const limit = Math.min(120, Math.max(1, params.limit ?? 60))

  const flags = getStreamFlags()
  let pool: StoredChannel[] = channels
  // temporarily-unlisted channels (consecutive probe failures / admin unlist)
  // drop out of the public directory — the record itself is never deleted
  if (!params.includeHidden) {
    pool = pool.filter((c) => flags.get(c.id)?.active !== false)
  }
  if (country) {
    const codes = COUNTRY_CODE_ALIASES[country] ?? [country]
    pool = pool.filter((c) =>
      country === "INT" ? !c.country : codes.includes(c.country ?? "")
    )
  }
  if (params.eligible) {
    pool = pool.filter(isEligibleChannel)
  }
  if (category) {
    pool = pool.filter((c) => c.categories.includes(category))
  }
  if (params.lang) {
    pool = pool.filter((c) => c.langs?.includes(params.lang as string))
  }
  if (params.quality) {
    pool = pool.filter((c) => qualityBucket(c.quality) === params.quality)
  }
  if (params.verified) {
    pool = pool.filter((c) => c.verified === 1)
  }
  if (q) {
    pool = pool.filter((c) => c.name.toLowerCase().includes(q))
  }

  if (sort === "name") {
    pool = [...pool].sort((a, b) => a.name.localeCompare(b.name))
  } else if (sort === "country") {
    pool = [...pool].sort(
      (a, b) => (a.country ?? "").localeCompare(b.country ?? "") || a.name.localeCompare(b.name)
    )
  } else if (sort === "category") {
    pool = [...pool].sort(
      (a, b) =>
        (a.categories[0] ?? "").localeCompare(b.categories[0] ?? "") || a.name.localeCompare(b.name)
    )
  } else if (sort === "shuffle") {
    pool = seededShuffle(pool, sortKeySeed(sort))
  } else {
    // relevance — probe-confirmed-working channels first, stored score order within
    // each group. Unchecked channels keep their normal ranking (a probe miss from
    // one vantage point is not proof a channel is down).
    const { healthy } = load()
    if (healthy.size > 0) {
      pool = [...pool.filter((c) => healthy.has(c.id)), ...pool.filter((c) => !healthy.has(c.id))]
    }
    const flags = getStreamFlags()
    if (flags.size > 0) {
      const isFreshOk = (id: string) => {
        const f = flags.get(id)
        return f?.ok === true && Date.now() - new Date(f.checkedAt).getTime() < 30 * 86400_000
      }
      pool = [...pool.filter((c) => isFreshOk(c.id)), ...pool.filter((c) => !isFreshOk(c.id))]
    }
  }

  const total = pool.length
  const start = (page - 1) * limit
  return {
    items: pool.slice(start, start + limit).map(toItem),
    total,
    page,
    limit,
  }
}

export function getChannelFull(id: string): ChannelFull | null {
  const c = load().byId.get(id)
  return c ? toFull(c) : null
}

/** Status map for the admin panel: flag (if any) per channel id. */
export function getFlagsFor(ids: string[]): Record<string, { ok: boolean; active: boolean; reason?: string; checkedAt: string }> {
  const flags = getStreamFlags()
  const out: Record<string, { ok: boolean; active: boolean; reason?: string; checkedAt: string }> = {}
  for (const id of ids) {
    const f = flags.get(id)
    if (f) out[id] = { ok: f.ok, active: f.active, reason: f.reason, checkedAt: f.checkedAt }
  }
  return out
}

const globalForEligible = globalThis as unknown as { __streamPlayEligible?: ChannelListItem[] }

/** The eligible channel pool (verified + logo + category + name) as client-safe
 *  list items — the exact set the Live TV discovery page publishes. Cached for
 *  the process lifetime; the underlying catalog JSON is static per deploy. */
export function getEligibleChannels(): ChannelListItem[] {
  if (globalForEligible.__streamPlayEligible) return globalForEligible.__streamPlayEligible
  const out = load()
    .channels.filter(isEligibleChannel)
    .map(toItem)
  globalForEligible.__streamPlayEligible = out
  return out
}

export function getChannelsByIds(ids: string[]): ChannelFull[] {
  const { byId } = load()
  const out: ChannelFull[] = []
  for (const id of ids) {
    const c = byId.get(id)
    if (c) out.push(toFull(c))
  }
  return out
}

/** Header requirements (user-agent / referrer) for a proxied URL. */
export function resolveProxyHeaders(channelId: string, url: string): { ua?: string; rf?: string } {
  const c = load().byId.get(channelId)
  if (!c) return {}
  let host = ""
  try {
    host = new URL(url).hostname
  } catch {
    return {}
  }
  let hostMatch: { ua?: string; rf?: string } | null = null
  for (const s of c.sources) {
    if (s.u === url) return { ua: s.ua, rf: s.rf }
    try {
      if (new URL(s.u).hostname === host && !hostMatch) {
        hostMatch = { ua: s.ua, rf: s.rf }
      }
    } catch {
      /* ignore */
    }
  }
  return hostMatch ?? {}
}

export function isAllowedProxyHost(hostname: string): boolean {
  return load().allHosts.has(hostname)
}

/** Number of channels whose id starts with the given prefix (e.g. "pb-" for the PlayBeat IPTV ingest). */
export function countChannelsByIdPrefix(prefix: string): number {
  return load().channels.reduce((n, c) => (c.id.startsWith(prefix) ? n + 1 : n), 0)
}

/** Hosts that logos in the catalog are allowed to come from. */
export function getLogoHosts(): Set<string> {
  const hosts = load().meta.logoHosts as string[] | undefined
  return new Set(hosts ?? [])
}
