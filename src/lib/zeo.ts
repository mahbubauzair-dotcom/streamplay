// Server-side Zeo VOD data layer (movies / series / episodes).
// Backed by data/zeo/zeo.db (SQLite, read-only) built by scripts/build_zeo_db.py.
//
// Credentials NEVER live in the DB — only numeric stream ids + container ext.
// Stream URLs are constructed server-side from ZEO_* env vars in /api/zeo/vod.
import "server-only"
import Database from "better-sqlite3"
import path from "path"

const DB_PATH = path.join(process.cwd(), "data", "zeo", "zeo.db")

const globalForZeo = globalThis as unknown as { __streamPlayZeo?: Database.Database }

function load(): Database.Database {
  if (globalForZeo.__streamPlayZeo) return globalForZeo.__streamPlayZeo
  const db = new Database(DB_PATH, { readonly: true, fileMustExist: true })
  db.pragma("query_only = 1")
  db.pragma("cache_size = -16000") // ~16 MB page cache
  globalForZeo.__streamPlayZeo = db
  return db
}

// ---------- row shapes ----------

export interface VodMovieRow {
  id: number
  name: string
  year: number | null
  quality: string | null
  lang: string | null
  cat: string
  ext: string
  logo: string
}

export interface VodSeriesRow {
  id: number
  name: string
  year: number | null
  langs: string | null
  eps: number
  logo: string
}

export interface VodEpisodeRow {
  id: number
  sid: number
  season: number
  episode: number | null
  label: string | null
  lang: string | null
  ext: string
}

export interface VodMetaCounts {
  movies: number
  series: number
  episodes: number
  cats: { name: string; count: number }[]
  langs: { code: string; count: number }[]
}

// ---------- helpers ----------

function escapeLike(q: string): string {
  return q.replace(/[\\%_]/g, (c) => `\\${c}`)
}

// The upstream titles occasionally contain junk "years" (2086, 2042 …).
// Anything beyond next year is not a real release year — null it out.
const MAX_PLAUSIBLE_YEAR = new Date().getUTCFullYear() + 1

function saneYear(year: number | null): number | null {
  if (year == null || year < 1900 || year > MAX_PLAUSIBLE_YEAR) return null
  return year
}

function movieWhere(q?: string, cat?: string, lang?: string, year?: number): { sql: string; args: unknown[] } {
  const clauses: string[] = []
  const args: unknown[] = []
  if (q) {
    clauses.push("sort LIKE ? ESCAPE '\\'")
    args.push(`%${escapeLike(q.trim().toLowerCase())}%`)
  }
  if (cat) {
    clauses.push("cat = ?")
    args.push(cat)
  }
  if (lang) {
    clauses.push("lang = ?")
    args.push(lang)
  }
  if (year != null) {
    // filter on the sanitized year so junk upstream years (2086…) can never
    // match — mirrors saneYear() exactly
    clauses.push(`(year BETWEEN 1900 AND ${MAX_PLAUSIBLE_YEAR} AND year = ?)`)
    args.push(year)
  }
  return { sql: clauses.length ? `WHERE ${clauses.join(" AND ")}` : "", args }
}

// One row per distinct (title, year): prefer mp4 > mkv > other, EN dubs first,
// posters when available. Keeps the grid clean while every version stays playable.
const DEDUPE_RANK = `
  ROW_NUMBER() OVER (
    PARTITION BY sort, year
    ORDER BY CASE ext WHEN 'mp4' THEN 0 WHEN 'mkv' THEN 1 ELSE 2 END,
             CASE lang WHEN 'EN' THEN 0 ELSE 1 END,
             CASE WHEN logo != '' THEN 0 ELSE 1 END,
             id DESC
  )`

export function queryMovies(params: {
  q?: string
  cat?: string
  lang?: string
  year?: number
  sort?: string
  page?: number
  limit?: number
}): { items: VodMovieRow[]; total: number; page: number; limit: number } {
  const db = load()
  const page = Math.max(1, params.page ?? 1)
  const limit = Math.min(120, Math.max(1, params.limit ?? 48))
  const { sql, args } = movieWhere(params.q, params.cat, params.lang, params.year)

  const total = (
    db.prepare(`SELECT COUNT(*) AS c FROM (SELECT 1 FROM movies ${sql} GROUP BY sort, year)`).get(...args) as { c: number }
  ).c

  // junk years (2086…) must not float to the top of "newest" — sort on the
  // sanitized value; SQL mirrors the JS sanitizer
  const saneExpr = `CASE WHEN year BETWEEN 1900 AND ${MAX_PLAUSIBLE_YEAR} THEN year ELSE NULL END`

  let order = `${saneExpr} IS NULL, ${saneExpr} DESC, name ASC` // newest first
  if (params.sort === "az") order = "name ASC"
  else if (params.sort === "za") order = "name DESC"
  else if (params.sort === "oldest") order = `${saneExpr} IS NULL, ${saneExpr} ASC, name ASC`

  const rows = (
    db
      .prepare(
        `WITH pool AS (
           SELECT id, name, year, quality, lang, cat, ext, logo, ${DEDUPE_RANK} AS rn
           FROM movies ${sql}
         )
         SELECT id, name, year, quality, lang, cat, ext, logo FROM pool
         WHERE rn = 1
         ORDER BY ${order}
         LIMIT ? OFFSET ?`
      )
      .all(...args, limit, (page - 1) * limit) as VodMovieRow[]
  ).map((r) => ({ ...r, year: saneYear(r.year) }))

  return { items: rows, total, page, limit }
}

export function getMovie(id: number): VodMovieRow | null {
  const row = load()
    .prepare(`SELECT id, name, year, quality, lang, cat, ext, logo FROM movies WHERE id = ?`)
    .get(id) as VodMovieRow | undefined
  return row ? { ...row, year: saneYear(row.year) } : null
}

export function querySeries(params: {
  q?: string
  lang?: string
  sort?: string
  page?: number
  limit?: number
}): { items: VodSeriesRow[]; total: number; page: number; limit: number } {
  const db = load()
  const page = Math.max(1, params.page ?? 1)
  const limit = Math.min(120, Math.max(1, params.limit ?? 48))
  const clauses: string[] = []
  const args: unknown[] = []
  if (params.q) {
    clauses.push("name LIKE ? ESCAPE '\\'")
    args.push(`%${escapeLike(params.q.trim().toLowerCase())}%`)
  }
  if (params.lang) {
    clauses.push("(',' || langs || ',') LIKE ?")
    args.push(`%,${params.lang},%`)
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : ""

  const total = (db.prepare(`SELECT COUNT(*) AS c FROM series ${where}`).get(...args) as { c: number }).c

  let order = "name ASC"
  if (params.sort === "largest") order = "eps DESC, name ASC"
  else if (params.sort === "newest")
    order = `CASE WHEN year BETWEEN 1900 AND ${MAX_PLAUSIBLE_YEAR} THEN year ELSE NULL END IS NULL, CASE WHEN year BETWEEN 1900 AND ${MAX_PLAUSIBLE_YEAR} THEN year ELSE NULL END DESC, name ASC`

  const rows = (
    (db
      .prepare(`SELECT id, name, year, langs, eps, logo FROM series ${where} ORDER BY ${order} LIMIT ? OFFSET ?`)
      .all(...args, limit, (page - 1) * limit) as VodSeriesRow[])
  ).map((r) => ({ ...r, year: saneYear(r.year) }))

  return { items: rows, total, page, limit }
}

export interface VodSeriesDetail {
  series: VodSeriesRow
  seasons: { season: number; eps: number }[]
  episodes: VodEpisodeRow[]
}

export function getSeriesDetail(id: number): VodSeriesDetail | null {
  const db = load()
  const series = db
    .prepare(`SELECT id, name, year, langs, eps, logo FROM series WHERE id = ?`)
    .get(id) as VodSeriesRow | undefined
  if (!series) return null
  const seasons = db
    .prepare(`SELECT season, COUNT(*) AS eps FROM episodes WHERE sid = ? GROUP BY season ORDER BY season`)
    .all(id) as { season: number; eps: number }[]
  const episodes = db
    .prepare(
      `SELECT id, sid, season, episode, label, lang, ext FROM episodes
       WHERE sid = ? ORDER BY season, episode IS NULL, episode, id`
    )
    .all(id) as VodEpisodeRow[]
  return { series: { ...series, year: saneYear(series.year) }, seasons, episodes }
}

export function getEpisode(id: number): VodEpisodeRow | null {
  const row = load()
    .prepare(`SELECT id, sid, season, episode, label, lang, ext FROM episodes WHERE id = ?`)
    .get(id) as VodEpisodeRow | undefined
  return row ?? null
}

export function getZeoMeta(): VodMetaCounts {
  const db = load()
  const movies = (db.prepare(`SELECT COUNT(*) AS c FROM movies`).get() as { c: number }).c
  const series = (db.prepare(`SELECT COUNT(*) AS c FROM series`).get() as { c: number }).c
  const episodes = (db.prepare(`SELECT COUNT(*) AS c FROM episodes`).get() as { c: number }).c
  const cats = db
    .prepare(`SELECT cat AS name, COUNT(*) AS count FROM movies GROUP BY cat ORDER BY count DESC`)
    .all() as { name: string; count: number }[]
  const langs = db
    .prepare(`SELECT lang AS code, COUNT(*) AS count FROM movies WHERE lang IS NOT NULL GROUP BY lang ORDER BY count DESC`)
    .all() as { code: string; count: number }[]
  return { movies, series, episodes, cats, langs }
}

export interface MovieFacets {
  categories: { name: string; count: number }[]
  languages: { code: string; count: number }[]
  years: { year: number; count: number }[]
  countries: { name: string; count: number }[]
}

/**
 * Public movies pool for /movies/ — FULL library scale (owner directive:
 * every unique movie browsable, not just the poster-complete subset).
 * One representative per distinct (sort, year) — the other rows are the same
 * title in additional qualities/sources, they stay reachable inside the app.
 * Gates kept: name length >= 2 (MOVIE_NAME_MIN). Gates dropped 2026-10-28:
 * poster-present, quality-label-present, sane-year (yearless titles render
 * without a year and stay playable; facets only count real years). Detail
 * URLs still attach only for registry titles (movies-list) — cards without
 * one open the app player via appUrl. Counts always match the grid.
 */
const MOVIE_NAME_MIN = 2

/** User filters applied on the representative (post-dedupe, post-gate) row —
 *  this mirrors the facet grouping exactly, so filtering by a facet value
 *  always returns exactly the facet count. */
function publicMovieWhere(q?: string, cat?: string, lang?: string, year?: number): { sql: string; args: unknown[] } {
  const clauses: string[] = []
  const args: unknown[] = []
  if (q) {
    clauses.push("name LIKE ? ESCAPE '\\'")
    args.push(`%${escapeLike(q.trim())}%`)
  }
  if (cat) {
    clauses.push("cat = ?")
    args.push(cat)
  }
  if (lang) {
    clauses.push("lang = ?")
    args.push(lang)
  }
  if (year != null) {
    clauses.push("year = ?")
    args.push(year)
  }
  return { sql: clauses.length ? ` AND ${clauses.join(" AND ")}` : "", args }
}

function publicMovieBase(filter: { sql: string; args: unknown[] }): { sql: string; args: unknown[] } {
  return {
    sql: `WITH base AS (
       SELECT id, name, sort, year, quality, lang, cat, ext, logo,
         ${DEDUPE_RANK} AS rn
       FROM movies
     )
     SELECT id, name, sort, year, quality, lang, cat, ext, logo
     FROM base
     WHERE rn = 1
       AND LENGTH(TRIM(name)) >= ${MOVIE_NAME_MIN}${filter.sql}`,
    args: filter.args,
  }
}

export function queryPublicMovies(params: {
  q?: string
  cat?: string
  lang?: string
  year?: number
  sort?: string
  page?: number
  limit?: number
}): { items: VodMovieRow[]; total: number; page: number; limit: number } {
  const db = load()
  const page = Math.max(1, params.page ?? 1)
  const limit = Math.min(120, Math.max(1, params.limit ?? 48))
  const filter = publicMovieWhere(params.q, params.cat, params.lang, params.year)
  const base = publicMovieBase(filter)

  const total = (
    db.prepare(`SELECT COUNT(*) AS c FROM (${base.sql})`).get(...base.args) as { c: number }
  ).c

  let order = `year DESC, name ASC` // newest first (year is non-null in this pool)
  if (params.sort === "az") order = "name COLLATE NOCASE ASC"
  else if (params.sort === "za") order = "name COLLATE NOCASE DESC"
  else if (params.sort === "oldest") order = "year ASC, name COLLATE NOCASE ASC"

  const rows = db
    .prepare(`SELECT * FROM (${base.sql}) ORDER BY ${order} LIMIT ? OFFSET ?`)
    .all(...base.args, limit, (page - 1) * limit) as VodMovieRow[]

  return { items: rows.map((r) => ({ ...r, year: saneYear(r.year) })), total, page, limit }
}

/**
 * Facet counts for the /movies/ discovery page, computed over the SAME
 * eligible public pool the grid browses (queryPublicMovies) — so chip
 * counts always match what filtering actually returns. The zeo dataset
 * carries no country column, so `countries` is always [] and any country
 * UI must stay hidden (no invented metadata).
 */
export function movieFacets(): MovieFacets {
  const db = load()
  const base = publicMovieBase({ sql: "", args: [] })
  const cats = db
    .prepare(`SELECT cat AS name, COUNT(*) AS count FROM (${base.sql}) GROUP BY cat ORDER BY count DESC, name ASC`)
    .all(...base.args) as { name: string; count: number }[]
  const langs = db
    .prepare(
      `SELECT lang AS code, COUNT(*) AS count FROM (${base.sql}) WHERE lang IS NOT NULL GROUP BY lang ORDER BY count DESC, code ASC`
    )
    .all(...base.args) as { code: string; count: number }[]
  const years = db
    .prepare(
      `SELECT year, COUNT(*) AS count FROM (${base.sql}) WHERE year IS NOT NULL AND year BETWEEN 1900 AND ${MAX_PLAUSIBLE_YEAR} GROUP BY year ORDER BY year DESC`
    )
    .all(...base.args) as { year: number; count: number }[]
  return { categories: cats, languages: langs, years, countries: [] }
}

// ---------- public series pool (used by /webseries/) ----------

/**
 * Public series pool for /webseries/ — the ENTIRE library, no name-length
 * gate (owner directive 2026-10-28: every number a card advertises must be
 * browsable). The old name >= 3 quality gate silently hid real short-titled
 * shows — '24' (192 eps), '3%' (118), 'V', 'S', 'O', two-letter Arabic soaps
 * — leaving 595 real episode rows unreachable while the homepage Episodes
 * stat advertised them. Gates kept: eps > 0 (a series with no episodes has
 * nothing to play — every listed card must be playable) and a non-blank
 * name. Gates dropped: poster-present (missing artwork renders the gradient
 * title fallback) and the sane-year filter (yearless series render without
 * a year, sort to the bottom, and never enter the year facet). Detail URLs
 * still attach only for registry titles — cards without one open the app
 * player via appUrl. Counts always match the grid.
 */

export interface PublicSeriesRow {
  id: number
  name: string
  year: number | null
  langs: string | null
  eps: number
  logo: string
  /** real season count from the episodes table; null when no episode rows exist */
  seasons: number | null
}

const globalForSeriesPool = globalThis as unknown as {
  __streamPlaySeriesSeasons?: Map<number, number>
  __streamPlaySeriesPool?: PublicSeriesRow[]
  __streamPlayPoolEpisodes?: number
}

function seriesSeasonCounts(): Map<number, number> {
  if (globalForSeriesPool.__streamPlaySeriesSeasons) {
    return globalForSeriesPool.__streamPlaySeriesSeasons
  }
  const rows = load()
    .prepare(`SELECT sid, COUNT(DISTINCT season) AS s FROM episodes GROUP BY sid`)
    .all() as Array<{ sid: number; s: number }>
  const map = new Map(rows.map((r) => [r.sid, r.s]))
  globalForSeriesPool.__streamPlaySeriesSeasons = map
  return map
}

/** Eligible series pool, computed once per process (the dataset is immutable
 *  at runtime) and reused by queryPublicSeries / seriesFacets. */
function publicSeriesPool(): PublicSeriesRow[] {
  if (globalForSeriesPool.__streamPlaySeriesPool) return globalForSeriesPool.__streamPlaySeriesPool
  const rows = load()
    .prepare(
      `SELECT id, name, year, langs, eps, logo FROM series
       WHERE eps > 0
         AND TRIM(name) != ''`
    )
    .all() as Array<Omit<PublicSeriesRow, "seasons">>
  const seasons = seriesSeasonCounts()
  const pool = rows
    .map((r) => ({ ...r, year: saneYear(r.year) }))
    .map((r) => ({ ...r, seasons: seasons.get(r.id) ?? null }))
  globalForSeriesPool.__streamPlaySeriesPool = pool
  return pool
}

/**
 * Episode rows reachable through the public pool — the exact number behind
 * the homepage "Series Episodes" stat. Every episode row in the dataset
 * belongs to a series (zero orphans), so once the pool covers all eps>0
 * series this equals the episodes table size; the explicit join keeps the
 * number honest by construction even if a future sync adds series whose
 * metadata says eps = 0 while episode rows exist.
 */
export function poolEpisodesTotal(): number {
  if (globalForSeriesPool.__streamPlayPoolEpisodes != null) {
    return globalForSeriesPool.__streamPlayPoolEpisodes
  }
  const row = load()
    .prepare(
      `SELECT COUNT(*) AS n FROM episodes e
       JOIN series s ON e.sid = s.id
       WHERE s.eps > 0 AND TRIM(s.name) != ''`
    )
    .get() as { n: number }
  globalForSeriesPool.__streamPlayPoolEpisodes = row.n
  return row.n
}

export function queryPublicSeries(params: {
  q?: string
  lang?: string
  year?: number
  seasons?: number
  /** "title" (A–Z, default) | "year" (newest first) */
  sort?: string
  page?: number
  limit?: number
}): { items: PublicSeriesRow[]; total: number; page: number; limit: number } {
  const page = Math.max(1, params.page ?? 1)
  const limit = Math.min(120, Math.max(1, params.limit ?? 48))

  const q = params.q?.trim().toLowerCase()
  const rows = publicSeriesPool().filter((r) => {
    if (q && !r.name.toLowerCase().includes(q)) return false
    if (params.lang && !(r.langs ?? "").split(",").map((c) => c.trim()).includes(params.lang)) return false
    if (params.year != null && r.year !== params.year) return false
    if (params.seasons != null && r.seasons !== params.seasons) return false
    return true
  })

  // deterministic ordering independent of JS collation (id tiebreak keeps
  // pages stable across processes, so pagination never skips/repeats)
  const byName = (a: PublicSeriesRow, b: PublicSeriesRow) => {
    const an = a.name.toLowerCase()
    const bn = b.name.toLowerCase()
    return an < bn ? -1 : an > bn ? 1 : a.id - b.id
  }
  if (params.sort === "year") {
    rows.sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || byName(a, b))
  } else {
    rows.sort(byName)
  }

  const total = rows.length
  const items = rows.slice((page - 1) * limit, (page - 1) * limit + limit)
  return { items, total, page, limit }
}

/** Exact-name lookup in the eligible pool (lowest id wins on title ties). */
export function findPublicSeriesByTitle(name: string): PublicSeriesRow | null {
  const target = name.trim().toLowerCase()
  let best: PublicSeriesRow | null = null
  for (const r of publicSeriesPool()) {
    if (r.name.toLowerCase() === target && (!best || r.id < best.id)) best = r
  }
  return best
}

export interface SeriesFacets {
  languages: { code: string; count: number }[]
  years: { year: number; count: number }[]
  /** real per-series season counts over the eligible pool (1 season, 2 seasons, …) */
  seasons: { seasons: number; count: number }[]
}

/**
 * Facet counts for /webseries/ over the SAME eligible pool the grid browses
 * (queryPublicSeries) — chip counts always match what filtering actually
 * returns. Languages honour the CSV `langs` column: a bilingual row counts
 * toward each of its codes and the language filter matches the same rows.
 * There is NO country facet — the dataset carries no production-country
 * metadata and audio language is not a country, so no country UI is rendered.
 */
export function seriesFacets(): SeriesFacets {
  const pool = publicSeriesPool()
  const langs = new Map<string, number>()
  const years = new Map<number, number>()
  const seasonCounts = new Map<number, number>()
  for (const r of pool) {
    for (const code of (r.langs ?? "").split(",").map((c) => c.trim()).filter(Boolean)) {
      langs.set(code, (langs.get(code) ?? 0) + 1)
    }
    if (r.year != null) years.set(r.year, (years.get(r.year) ?? 0) + 1)
    if (r.seasons != null) seasonCounts.set(r.seasons, (seasonCounts.get(r.seasons) ?? 0) + 1)
  }
  return {
    languages: [...langs.entries()]
      .map(([code, count]) => ({ code, count }))
      .sort((a, b) => b.count - a.count || (a.code < b.code ? -1 : 1)),
    years: [...years.entries()].map(([year, count]) => ({ year, count })).sort((a, b) => b.year - a.year),
    seasons: [...seasonCounts.entries()]
      .map(([seasons, count]) => ({ seasons, count }))
      .sort((a, b) => a.seasons - b.seasons),
  }
}

// ---------- poster-host allowlist (used by /api/logo-proxy) ----------

const globalForVodLogoHosts = globalThis as unknown as {
  __streamPlayVodLogoHosts?: Set<string>
}

/**
 * Fixed host allowlist for VOD (movie/series) poster images, derived from
 * the same local read-only dataset — never from request input. Computed
 * once per process in SQL (DISTINCT over ~150k rows via substr/instr),
 * then port-stripped and lower-cased in JS.
 */
export function getVodLogoHosts(): Set<string> {
  if (globalForVodLogoHosts.__streamPlayVodLogoHosts) {
    return globalForVodLogoHosts.__streamPlayVodLogoHosts
  }
  const db = load()
  const hostExpr = `CASE
    WHEN logo LIKE 'https://%' THEN substr(logo, 9, instr(substr(logo, 9) || '/', '/') - 1)
    WHEN logo LIKE 'http://%' THEN substr(logo, 8, instr(substr(logo, 8) || '/', '/') - 1)
  END`
  const rows = db
    .prepare(
      `SELECT DISTINCT ${hostExpr} AS host FROM movies WHERE logo LIKE 'http://%' OR logo LIKE 'https://%'
       UNION
       SELECT DISTINCT ${hostExpr} AS host FROM series WHERE logo LIKE 'http://%' OR logo LIKE 'https://%'`
    )
    .all() as { host: string | null }[]
  const hosts = new Set<string>()
  for (const r of rows) {
    if (!r.host) continue
    const h = r.host.split(":")[0].trim().toLowerCase()
    if (h) hosts.add(h)
  }
  globalForVodLogoHosts.__streamPlayVodLogoHosts = hosts
  return hosts
}

// ---------- stream resolution (used by /api/zeo/vod) ----------

export function resolveVodStream(
  kind: "movie" | "ep",
  id: number
): { ext: string } | null {
  const db = load()
  if (kind === "movie") {
    const row = db.prepare(`SELECT ext FROM movies WHERE id = ?`).get(id) as { ext: string } | undefined
    return row ?? null
  }
  const row = db.prepare(`SELECT ext FROM episodes WHERE id = ?`).get(id) as { ext: string } | undefined
  return row ?? null
}
