import "server-only";
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { siteUrl, absoluteUrl, slugify, categoryLabel } from "./site";

// re-exported for registry consumers
export { siteUrl, absoluteUrl, slugify, categoryLabel };

/**
 * SEO content registry — the SINGLE source of truth for which public URLs
 * exist, which are indexable, and what their metadata is.
 *
 * HONESTY RULES (enforced here, tested in tests/routes-seo.test.ts):
 * - Only VERIFIED catalog fields are used: name, year, category, language,
 *   quality, episode counts, country, logo. No synopsis/plot field exists in
 *   the source catalog, so descriptions are fact-derived and every such
 *   record carries a warning + "needs editorial review" flag in the manifest.
 * - Nothing is invented: no ratings, no availability promises, no dates.
 * - Stream sources / provider URLs never enter metadata or page HTML.
 * - lastmod is NOT emitted (no trustworthy per-record timestamps exist).
 *
 * Eligibility gates (data-driven, reported in the manifest):
 * - movies:  representative of a distinct (sort,year) group, has poster,
 *            plausible year, non-empty quality field (curated slice)
 * - series:  poster + episodes > 0 + plausible year + name >= 3 chars
 *            (detail page shows the REAL season/episode list)
 * - channel: verified flag + logo + >= 1 category + name >= 3 chars
 * - category pages (live-tv): >= MIN_MEMBERS eligible channels
 */

const MAX_PLAUSIBLE_YEAR = new Date().getUTCFullYear() + 1;
const MOVIE_NAME_MIN = 2;
const SERIES_NAME_MIN = 3;
const CHANNEL_NAME_MIN = 3;
export const CATEGORY_MIN_MEMBERS = 12;

const SYNOPSIS_WARNING =
  "no synopsis field in source catalog — description generated from verified facts only; needs editorial review";
const TMDB_SYNOPSIS_WARNING =
  "synopsis from TMDB (third-party metadata, attributed on the page)";

// ---------- TMDB enrichment cache (build-time; data/tmdb/enrich.json) ----------

const gTmdb = globalThis as unknown as {
  __spTmdbCache?: Record<string, { overview: string | null; tmdb?: number }>;
};

function tmdbEnrichment(kind: "movie" | "series", id: number): { overview: string; tmdbId: number } | null {
  if (!gTmdb.__spTmdbCache) {
    try {
      gTmdb.__spTmdbCache = JSON.parse(
        fs.readFileSync(path.join(process.cwd(), "data", "tmdb", "enrich.json"), "utf8")
      );
    } catch {
      gTmdb.__spTmdbCache = {}; // no cache file — enrichment simply absent
    }
  }
  const cache = gTmdb.__spTmdbCache;
  const hit = cache ? cache[`${kind}/${id}`] : undefined;
  return hit && hit.overview ? { overview: hit.overview, tmdbId: hit.tmdb ?? 0 } : null;
}

function trimSentence(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 20)).trimEnd() + "…";
}

// ---------- row shapes ----------

export interface MovieRec {
  id: number;
  name: string;
  year: number | null;
  quality: string | null;
  lang: string | null;
  cat: string;
  ext: string;
  logo: string;
}
export interface SeriesRec {
  id: number;
  name: string;
  year: number | null;
  langs: string | null;
  eps: number;
  logo: string;
  seasons: number;
}
export interface ChannelRec {
  id: string;
  name: string;
  country: string | null;
  categories: string[];
  logo: string;
  quality: string | null;
  verified: number;
}

export type RegistryKind = "landing" | "movie" | "series" | "channel" | "category";

export interface RegistryEntry {
  kind: RegistryKind;
  slug: string | null;
  url: string; // site path, trailing slash normalized
  canonical: string; // absolute production URL
  title: string;
  description: string;
  h1: string;
  ogImage: string | null;
  indexable: boolean;
  sourceFields: string[];
  warnings: string[];
  /** editorial focus keyword (spec Part 1) — descriptive only, never a metric */
  focusKeyword?: string;
  movieId?: number;
  seriesId?: number;
  /** verified episode count — series entries only (featured-wall ordering) */
  eps?: number;
  channelId?: string;
  categoryKey?: string;
  /** Real synopsis from TMDB (build-time enrichment, attributed on page). */
  tmdbOverview?: string;
  /** TMDB numeric id when confidently matched. */
  tmdbId?: number;
}

/**
 * Drama section data — tiered so Indian/Pakistani daily dramas lead the page.
 * Tiers are disjoint (a series appears in exactly one, first match wins):
 * 1. dailySoaps  — playlist group "IN - Indian Daily Soap" (the core ask)
 * 2. hindiShows  — playlist group "IN - Hindi TV Show" (long-running soaps)
 * 3. pakistani   — playlist groups "PK - *" (Pakistani / HUM TV / ARY)
 * 4. indianSeries — remaining "IN - *" groups (web/TV dramas, dubbed/anime excluded)
 * Entries either reuse the series registry entry (/webseries/ canonical, when
 * the record already qualifies there) or a drama-exclusive entry with its own
 * /drama/{slug}/ canonical (records excluded from `series` — mostly yearless
 * daily soaps). Only the exclusive ones are published to `all`/sitemap.
 */
export interface DramaTiers {
  dailySoaps: RegistryEntry[];
  hindiShows: RegistryEntry[];
  pakistani: RegistryEntry[];
  indianSeries: RegistryEntry[];
}

export interface SeoRegistry {
  builtAt: string;
  landings: RegistryEntry[];
  movies: RegistryEntry[];
  series: RegistryEntry[];
  dramas: RegistryEntry[];
  dramaTiers: DramaTiers;
  channels: RegistryEntry[];
  categories: RegistryEntry[];
  all: RegistryEntry[];
  counts: {
    moviesTotalGroups: number;
    moviesEligible: number;
    seriesTotal: number;
    seriesEligible: number;
    dramasEligible: number;
    channelsTotal: number;
    channelsEligible: number;
    categoriesEligible: number;
  };
}

// ---------- data access (own readonly connection, cached like zeo.ts) ----------

const g = globalThis as unknown as {
  __spSeoDb?: Database.Database;
  __spSeoChannels?: ChannelRec[];
  __spSeoRegistry?: { at: number; reg: SeoRegistry };
};

function zeoDb(): Database.Database {
  if (g.__spSeoDb) return g.__spSeoDb;
  const db = new Database(path.join(process.cwd(), "data", "zeo", "zeo.db"), {
    readonly: true,
    fileMustExist: true,
  });
  db.pragma("query_only = 1");
  g.__spSeoDb = db;
  return db;
}

function loadChannels(): ChannelRec[] {
  if (g.__spSeoChannels) return g.__spSeoChannels;
  const raw = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "data", "channels.json"), "utf8")
  ) as Array<Record<string, unknown>>;
  g.__spSeoChannels = raw.map((c) => ({
    id: String(c.id),
    name: String(c.name ?? ""),
    country: (c.country as string) ?? null,
    categories: Array.isArray(c.categories) ? (c.categories as string[]) : [],
    logo: typeof c.logo === "string" ? c.logo : "",
    quality: (c.quality as string) ?? null,
    verified: typeof c.verified === "number" ? c.verified : 0,
  }));
  return g.__spSeoChannels;
}

function saneYear(y: number | null): number | null {
  return y != null && y >= 1900 && y <= MAX_PLAUSIBLE_YEAR ? y : null;
}

function eraLike(cat: string): boolean {
  return /^\d{4}/.test(cat.trim());
}

// categoryLabel is imported from ./site (single definition)

// ---------- metadata builders (deterministic from verified inputs) ----------

function movieMeta(m: MovieRec): Pick<RegistryEntry, "title" | "description" | "h1" | "focusKeyword"> & { _tmdb?: { overview: string; tmdbId: number } } {
  const year = saneYear(m.year);
  const yPart = year ? ` (${year})` : "";
  const tmdb = tmdbEnrichment("movie", m.id);
  const genre = m.cat && !eraLike(m.cat) ? m.cat : null;
  // Verified facts only: genre / language / quality come from catalog fields.
  // The invitation is deliberately "explore details / check availability" —
  // the catalogue cannot promise per-item playability (spec Part 2).
  // With a confident TMDB match, the real synopsis leads the description.
  const bits: string[] = [];
  if (genre) bits.push(`a ${genre} movie`);
  if (m.lang) bits.push(`audio in ${m.lang}`);
  if (m.quality) bits.push(`listed with ${m.quality} streaming quality`);
  const fact = bits.length ? bits.join(", ") : "with full details from the StreamPlay catalogue";
  const description = tmdb
    ? `${trimSentence(tmdb.overview, 118)} Watch ${m.name}${yPart} on StreamPlay.`
    : `Explore ${m.name}${yPart} on StreamPlay — ${fact}. Open the movie page to see details and check viewing availability in the catalogue.`;
  return {
    title: `${m.name}${yPart} | StreamPlay`.slice(0, 160),
    description: description.replace(/\s+/g, " "),
    h1: `${m.name}${yPart}`,
    focusKeyword: `${m.name}${year ? ` ${year}` : ""}`.toLowerCase(),
    ...(tmdb ? { _tmdb: tmdb } : {}),
  };
}

function seriesMeta(s: SeriesRec): Pick<RegistryEntry, "title" | "description" | "h1" | "focusKeyword"> & { _tmdb?: { overview: string; tmdbId: number } } {
  const year = saneYear(s.year);
  const yPart = year ? ` (${year})` : "";
  const tmdb = tmdbEnrichment("series", s.id);
  // "Episodes" in the title only when episode data actually exists (spec).
  const hasEps = s.eps > 0;
  const seasonWord = s.seasons === 1 ? "season" : "seasons";
  const epWord = s.eps === 1 ? "episode" : "episodes";
  const langPart = s.langs ? ` Available in ${s.langs}.` : "";
  const epsPart = hasEps ? ` The catalogue lists ${s.eps} ${epWord} across ${s.seasons} ${seasonWord}.` : "";
  const description = tmdb
    ? `${trimSentence(tmdb.overview, 110)} Browse ${s.name}${yPart} episodes on StreamPlay.`
    : `Discover ${s.name}${yPart} on StreamPlay.${epsPart}${langPart} Open the series page to browse details and check viewing availability.`;
  return {
    title: `${s.name}${yPart} – Series${hasEps ? " & Episodes" : ""} | StreamPlay`.slice(0, 160),
    description: description.replace(/\s+/g, " "),
    h1: `${s.name}${yPart}`,
    focusKeyword: `${s.name}${year ? ` ${year}` : ""}`.toLowerCase(),
    ...(tmdb ? { _tmdb: tmdb } : {}),
  };
}

function channelMeta(c: ChannelRec): Pick<RegistryEntry, "title" | "description" | "h1" | "focusKeyword"> {
  const cats = c.categories.slice(0, 2).map(categoryLabel).join(" & ") || "free";
  const country = c.country ? ` from ${c.country}` : "";
  const verified = c.verified === 1 ? " Listed as a verified free channel." : "";
  // Same brand, different country (Arte DE vs FR…) is a DIFFERENT real
  // channel — the ISO country code is a verified field and keeps titles
  // unique. Channels without a country fall back to the plain form; any
  // remaining collisions are resolved by dedupeChannelTitles() below.
  const cc = c.country ? ` (${c.country.toUpperCase()})` : "";
  // No "watch live now" promise — availability is checked at playback time.
  return {
    title: `${c.name}${cc} – Live TV | StreamPlay`.slice(0, 160),
    description: `${c.name}${cc} is a ${cats} channel${country} listed on StreamPlay.${verified} Open the channel page for details and to watch in your browser.`.replace(
      /\s+/g,
      " "
    ),
    h1: c.name,
    focusKeyword: `${c.name} live tv`.toLowerCase(),
  };
}

const CHANNEL_TITLE_SUFFIX = " – Live TV | StreamPlay";

function titleKey(t: string): string {
  return t.replace(/\s+/g, " ").trim().toLowerCase();
}

/**
 * Guarantee globally unique channel titles (spec: unique metadata per public
 * route). Pass 1: append the first category label to colliding entries.
 * Pass 2 (last resort): drop the later slug of an irreducible collision so
 * no two public pages share a title. Deterministic: same catalog in => same
 * eligible set out.
 */
function dedupeChannelTitles(entries: RegistryEntry[]): RegistryEntry[] {
  const hasDup = (() => {
    const seen = new Set<string>();
    for (const e of entries) {
      const k = titleKey(e.title);
      if (seen.has(k)) return true;
      seen.add(k);
    }
    return false;
  })();
  if (!hasDup) return entries;

  for (const e of entries) {
    const rec = e.channelId ? getChannelRecord(e.channelId) : null;
    const cat = rec?.categories[0] ? ` ${categoryLabel(rec.categories[0])}` : "";
    const base = e.title.replace(CHANNEL_TITLE_SUFFIX, "");
    e.title = `${base}${cat}${CHANNEL_TITLE_SUFFIX}`.slice(0, 160);
  }

  const keep = new Set<string>();
  const out: RegistryEntry[] = [];
  for (const e of entries) {
    const k = titleKey(e.title);
    if (keep.has(k)) continue; // irreducible duplicate — excluded from the public set
    keep.add(k);
    out.push(e);
  }
  return out;
}

/**
 * Safety net for movie/series records: if two records ever produce the same
 * normalized title, keep the first (registration order is deterministic) and
 * exclude the rest from the public set. Zero collisions in the current
 * catalog; this only exists so the invariant can never regress silently.
 */
function dropTitleCollisions(entries: RegistryEntry[]): RegistryEntry[] {
  const keep = new Set<string>();
  const out: RegistryEntry[] = [];
  for (const e of entries) {
    const k = titleKey(e.title);
    if (keep.has(k)) continue;
    keep.add(k);
    out.push(e);
  }
  return out;
}

function categoryMeta(key: string, count: number): Pick<RegistryEntry, "title" | "description" | "h1" | "focusKeyword"> {
  const label = categoryLabel(key);
  // These pages list live-TV channels only, so the title names that media
  // type (spec: use only the media types present on the page).
  return {
    title: `${label} Live TV Channels | StreamPlay`.slice(0, 160),
    description: `Browse ${count} ${label} live TV channels in the StreamPlay directory. See channel details and open a channel to check availability in your browser.`,
    h1: `${label} Live TV Channels`,
    focusKeyword: `${label.toLowerCase()} live tv channels`,
  };
}

// ---------- registry build ----------

/**
 * Artwork must load over https from our own origin: public pages point at
 * the app's existing /api/logo-proxy relay (same-origin, host-allowlisted
 * against the catalog's logo hosts, server-cached). This also avoids
 * publishing third-party artwork hosts and fixes mixed-content on pages.
 */
function proxiedImage(u: string | null): string | null {
  if (!u) return null;
  return absoluteUrl(`/api/logo-proxy?u=${encodeURIComponent(u)}`);
}

function movieEntry(m: MovieRec): RegistryEntry {
  const slug = `${slugify(m.name)}-${m.id}`;
  const meta = movieMeta(m);
  const { _tmdb, ...rest } = meta;
  return {
    kind: "movie",
    slug,
    url: `/movies/${slug}/`,
    canonical: absoluteUrl(`/movies/${slug}/`),
    ...rest,
    ...(_tmdb ? { tmdbOverview: _tmdb.overview, tmdbId: _tmdb.tmdbId } : {}),
    ogImage: proxiedImage(m.logo || null),
    indexable: true,
    sourceFields: ["name", "year", "cat", "lang", "quality", "ext", "logo", ...(_tmdb ? ["tmdb-overview"] : [])],
    warnings: [_tmdb ? TMDB_SYNOPSIS_WARNING : SYNOPSIS_WARNING],
    movieId: m.id,
  };
}

function seriesEntry(s: SeriesRec): RegistryEntry {
  const slug = `${slugify(s.name)}-${s.id}`;
  const meta = seriesMeta(s);
  const { _tmdb, ...rest } = meta;
  return {
    kind: "series",
    slug,
    url: `/webseries/${slug}/`,
    canonical: absoluteUrl(`/webseries/${slug}/`),
    ...rest,
    ...(_tmdb ? { tmdbOverview: _tmdb.overview, tmdbId: _tmdb.tmdbId } : {}),
    ogImage: proxiedImage(s.logo || null),
    indexable: true,
    sourceFields: ["name", "year", "langs", "eps", "seasons", "logo", ...(_tmdb ? ["tmdb-overview"] : [])],
    warnings: [_tmdb ? TMDB_SYNOPSIS_WARNING : SYNOPSIS_WARNING],
    seriesId: s.id,
    eps: s.eps,
  };
}

function channelEntry(c: ChannelRec): RegistryEntry {
  const slug = slugify(c.id);
  const meta = channelMeta(c);
  return {
    kind: "channel",
    slug,
    url: `/live-tv/${slug}/`,
    canonical: absoluteUrl(`/live-tv/${slug}/`),
    ...meta,
    ogImage: proxiedImage(c.logo || null),
    indexable: true,
    sourceFields: ["name", "categories", "country", "verified", "quality", "logo"],
    warnings: [],
    channelId: c.id,
  };
}

/** Drama-exclusive series entry — own canonical under /drama/ (see DramaTiers). */
function dramaEntry(s: SeriesRec): RegistryEntry {
  const slug = `${slugify(s.name)}-${s.id}`;
  const meta = seriesMeta(s);
  const { _tmdb, ...rest } = meta;
  return {
    kind: "series",
    slug,
    url: `/drama/${slug}/`,
    canonical: absoluteUrl(`/drama/${slug}/`),
    ...rest,
    ...(_tmdb ? { tmdbOverview: _tmdb.overview, tmdbId: _tmdb.tmdbId } : {}),
    ogImage: proxiedImage(s.logo || null),
    indexable: true,
    sourceFields: ["name", "year", "langs", "eps", "seasons", "logo", ...(_tmdb ? ["tmdb-overview"] : [])],
    warnings: [_tmdb ? TMDB_SYNOPSIS_WARNING : SYNOPSIS_WARNING],
    seriesId: s.id,
    eps: s.eps,
  };
}

function categoryEntry(key: string, count: number): RegistryEntry {
  const slug = slugify(key);
  const meta = categoryMeta(key, count);
  return {
    kind: "category",
    slug,
    url: `/live-tv/category/${slug}/`,
    canonical: absoluteUrl(`/live-tv/category/${slug}/`),
    ...meta,
    ogImage: null,
    indexable: true,
    sourceFields: ["categories", "count-of-eligible-channels"],
    warnings: [],
    categoryKey: key,
  };
}

export function buildRegistry(): SeoRegistry {
  if (g.__spSeoRegistry && Date.now() - g.__spSeoRegistry.at < 10 * 60 * 1000) {
    return g.__spSeoRegistry.reg;
  }

  const db = zeoDb();
  const maxYear = MAX_PLAUSIBLE_YEAR;

  // Movies: one representative per distinct (sort, year) — same ranking the
  // app grid uses (mp4 > mkv > other, EN first, poster, newest id). A group
  // is eligible when ANY of its rows carries a quality label; the group's
  // displayed quality is the best label available across its rows.
  const movieRows = db
    .prepare(
      `WITH base AS (
         SELECT id, name, sort, year, quality, lang, cat, ext, logo,
           ROW_NUMBER() OVER (
             PARTITION BY sort, year
             ORDER BY CASE ext WHEN 'mp4' THEN 0 WHEN 'mkv' THEN 1 ELSE 2 END,
                      CASE lang WHEN 'EN' THEN 0 ELSE 1 END,
                      CASE WHEN logo != '' THEN 0 ELSE 1 END,
                      id DESC
           ) AS rn,
           MAX(CASE WHEN quality IS NOT NULL AND quality != '' THEN quality END) OVER (PARTITION BY sort, year) AS best_quality
         FROM movies
       )
       SELECT id, name, year, quality, lang, cat, ext, logo, best_quality
       FROM base
       WHERE rn = 1
         AND logo != ''
         AND year IS NOT NULL AND year BETWEEN 1900 AND ?
         AND LENGTH(TRIM(name)) >= ?
         AND best_quality IS NOT NULL`
    )
    .all(maxYear, MOVIE_NAME_MIN) as Array<MovieRec & { best_quality: string | null }>;

  const movies = dropTitleCollisions(
    movieRows.map((r) =>
      movieEntry({ ...r, quality: r.quality || r.best_quality || null })
    )
  );

  // Series
  const seasonRows = db
    .prepare(`SELECT sid, COUNT(DISTINCT season) AS s FROM episodes GROUP BY sid`)
    .all() as Array<{ sid: number; s: number }>;
  const seasonCounts = new Map<number, number>(seasonRows.map((r) => [r.sid, r.s]));
  const seriesRows = db
    .prepare(
      `SELECT id, name, year, langs, eps, logo FROM series
       WHERE logo != '' AND eps > 0
         AND year IS NOT NULL AND year BETWEEN 1900 AND ?
         AND LENGTH(TRIM(name)) >= ?`
    )
    .all(maxYear, SERIES_NAME_MIN) as Array<SeriesRec>;
  const series = dropTitleCollisions(
    seriesRows.map((r) => seriesEntry({ ...r, seasons: Math.max(1, seasonCounts.get(r.id) ?? 1) }))
  );

  // Channels
  const channelsAll = loadChannels();
  const eligibleChannels = channelsAll.filter(
    (c) =>
      c.verified === 1 &&
      c.logo &&
      c.categories.length > 0 &&
      c.name.trim().length >= CHANNEL_NAME_MIN
  );
  const channels = dedupeChannelTitles(
    eligibleChannels.map(channelEntry).sort((a, b) => a.title.localeCompare(b.title))
  );

  // Category pages built from ELIGIBLE channels only (real member lists)
  const byCat = new Map<string, number>();
  for (const c of eligibleChannels) {
    for (const k of c.categories) byCat.set(k, (byCat.get(k) ?? 0) + 1);
  }
  const categories = [...byCat.entries()]
    .filter(([, n]) => n >= CATEGORY_MIN_MEMBERS)
    .sort((a, b) => b[1] - a[1])
    .map(([k, n]) => categoryEntry(k, n));

  const landings: RegistryEntry[] = [
    {
      kind: "landing",
      slug: null,
      url: "/",
      canonical: absoluteUrl("/"),
      title: "StreamPlay | Discover Movies, Series & Live TV",
      description:
        "Explore movies, web series and live TV on StreamPlay. Browse entertainment categories, discover titles and find your next watch in one place.",
      h1: "Discover Movies, Series & Live TV",
      ogImage: absoluteUrl("/brand/og.jpg"),
      indexable: true,
      sourceFields: ["approved-copy"],
      warnings: [],
      focusKeyword: "movies, series and live TV",
    },
    {
      kind: "landing",
      slug: null,
      url: "/movies/",
      canonical: absoluteUrl("/movies/"),
      title: "Explore Movies by Category & Language | StreamPlay",
      description:
        "Explore the StreamPlay movie catalogue by category, language and release year. View movie details and check viewing availability in the StreamPlay app.",
      h1: "Discover your next great movie.",
      ogImage: absoluteUrl("/brand/og.jpg"),
      indexable: true,
      sourceFields: ["approved-copy", "movies-catalog"],
      warnings: [],
      focusKeyword: "explore movies",
    },
    {
      kind: "landing",
      slug: null,
      url: "/webseries/",
      canonical: absoluteUrl("/webseries/"),
      title: "Discover Web Series & TV Shows | StreamPlay",
      description:
        "Explore the StreamPlay web series catalogue by language, season count and release year. View series details and check viewing availability in the StreamPlay app.",
      h1: "Big stories. One more episode.",
      ogImage: absoluteUrl("/brand/og.jpg"),
      indexable: true,
      sourceFields: ["approved-copy", "series-catalog"],
      warnings: [],
      focusKeyword: "discover web series",
    },
    {
      kind: "landing",
      slug: null,
      url: "/live-tv/",
      canonical: absoluteUrl("/live-tv/"),
      title: "Live TV Channels Online | News, Sports & Entertainment | StreamPlay",
      description:
        "Explore live TV channels online on StreamPlay. Browse news, sports, entertainment, movies and music channels by category and country.",
      h1: "Live TV Channels Online — News, Sports & Entertainment",
      ogImage: absoluteUrl("/brand/og.jpg"),
      indexable: true,
      sourceFields: ["approved-copy", "channels-catalog"],
      warnings: [],
      focusKeyword: "live TV channels online",
    },
    {
      kind: "landing",
      slug: null,
      url: "/browse/",
      canonical: absoluteUrl("/browse/"),
      // The Watch/Browse destination: the page surfaces the A–Z channel
      // directory PLUS featured movies and series sections, so this approved
      // catalogue-level copy is accurate for everything it names.
      title: "Browse Movies, Series & Live TV | StreamPlay",
      description:
        "Browse StreamPlay's entertainment catalogue to explore movies, series and live channels. Find titles and discover what interests you.",
      h1: "Browse All Channels",
      ogImage: absoluteUrl("/brand/og.jpg"),
      indexable: true,
      sourceFields: ["approved-copy", "channels-catalog", "movies-catalog", "series-catalog"],
      warnings: [],
      focusKeyword: "browse movies, series and live TV",
    },
    {
      kind: "landing",
      slug: null,
      url: "/drama/",
      canonical: absoluteUrl("/drama/"),
      // Titled around the section's actual content: Indian/Pakistani daily
      // dramas lead the page (tier order), backed by verified catalog fields.
      // APPENDED LAST so existing positional ENTRY_INDEX constants (1–4)
      // keep pointing at the same landings.
      title: "Indian & Pakistani Daily Dramas | StreamPlay",
      description:
        "Explore Indian daily soaps, Hindi TV shows and Pakistani drama serials on StreamPlay. Browse episode libraries, discover new stories and check viewing availability in the catalogue.",
      h1: "Indian & Pakistani Dramas",
      ogImage: absoluteUrl("/brand/og.jpg"),
      indexable: true,
      sourceFields: ["approved-copy", "series-catalog"],
      warnings: [],
      focusKeyword: "indian and pakistani dramas",
    },
  ];

  // Drama section — Indian & Pakistani daily dramas, tiered. Same gates as
  // `series` except the year gate (most daily soaps carry no year in the
  // catalog and would otherwise never be publishable). Hindi-dubbed and
  // anime groups are excluded so the section stays drama-focused.
  const dramaRows = db
    .prepare(
      `SELECT id, name, year, langs, eps, logo, groups FROM series
       WHERE logo != '' AND eps > 0
         AND LENGTH(TRIM(name)) >= ?
         AND (year IS NULL OR year BETWEEN 1900 AND ?)
         AND (
           groups LIKE '%Indian Daily Soap%'
           OR groups LIKE '%Hindi TV Show%'
           OR groups LIKE 'PK -%'
           OR (groups LIKE 'IN -%' AND groups NOT LIKE '%Dubbed%' AND groups NOT LIKE '%Anime%')
         )`
    )
    .all(SERIES_NAME_MIN, maxYear) as Array<SeriesRec & { groups: string | null }>;

  const seriesIdToEntry = new Map<number, RegistryEntry>();
  for (const e of series) if (e.seriesId != null) seriesIdToEntry.set(e.seriesId, e);

  // Global title uniqueness (metadata audit invariant) is enforced DURING tier
  // assignment: a drama record whose title is already public (or collides with
  // another drama record) is excluded entirely.
  const usedTitles = new Set(
    [...landings, ...movies, ...series].map((e) => titleKey(e.title))
  );

  const dramaTiers: DramaTiers = {
    dailySoaps: [],
    hindiShows: [],
    pakistani: [],
    indianSeries: [],
  };
  const dramaSeen = new Set<number>();
  const dramaNew: RegistryEntry[] = []; // entries NOT already in `series`
  const dramaRowsSorted = [...dramaRows].sort(
    (a, b) => b.eps - a.eps || a.name.localeCompare(b.name)
  );
  for (const r of dramaRowsSorted) {
    const g = r.groups ?? "";
    const tier = g.includes("Indian Daily Soap")
      ? dramaTiers.dailySoaps
      : g.includes("Hindi TV Show")
        ? dramaTiers.hindiShows
        : g.includes("PK -")
          ? dramaTiers.pakistani
          : g.includes("IN -")
            ? dramaTiers.indianSeries
            : null; // matched only via leftover conditions — not a drama tier
    if (!tier) continue;
    if (dramaSeen.has(r.id)) continue;
    const existing = seriesIdToEntry.get(r.id);
    if (existing) {
      dramaSeen.add(r.id);
      tier.push(existing);
    } else {
      const entry = dramaEntry({ ...r, seasons: Math.max(1, seasonCounts.get(r.id) ?? 1) });
      const k = titleKey(entry.title);
      if (usedTitles.has(k)) continue; // title collision — excluded from the public set
      usedTitles.add(k);
      dramaSeen.add(r.id);
      tier.push(entry);
      dramaNew.push(entry);
    }
  }
  const dramas = dramaNew;

  const reg: SeoRegistry = {
    builtAt: new Date().toISOString(),
    landings,
    movies,
    series,
    dramas,
    dramaTiers,
    channels,
    categories,
    all: [...landings, ...categories, ...movies, ...series, ...dramas, ...channels],
    counts: {
      moviesTotalGroups: (
        db.prepare(`SELECT COUNT(*) AS c FROM (SELECT 1 FROM movies GROUP BY sort, year)`).get() as { c: number }
      ).c,
      moviesEligible: movies.length,
      seriesTotal: (
        db.prepare(`SELECT COUNT(*) AS c FROM series`).get() as { c: number }
      ).c,
      seriesEligible: series.length,
      dramasEligible: dramaSeen.size,
      channelsTotal: channelsAll.length,
      channelsEligible: channels.length,
      categoriesEligible: categories.length,
    },
  };

  g.__spSeoRegistry = { at: Date.now(), reg };
  return reg;
}

// ---------- featured-wall selection ----------

/** First visible character is basic Latin (letters/digits/punctuation).
 * The catalog also contains CJK/Arabic original-language titles; public
 * featured walls must not surface those at the very top by default. */
export function isBasicLatinTitle(title: string): boolean {
  const c = title.trimStart().charCodeAt(0);
  return c > 0x20 && c < 0x7f;
}

/** Featured wall for /webseries/: Latin-script titles first, then the
 * largest catalogs (most episodes), title as deterministic tiebreak.
 * Uses only verified catalog fields. */
export function featuredSeriesEntries(all: RegistryEntry[], limit = 48): RegistryEntry[] {
  return all
    .filter((e) => e.eps != null && isBasicLatinTitle(e.title))
    .sort((a, b) => b.eps! - a.eps! || a.title.localeCompare(b.title))
    .slice(0, limit);
}

// ---------- catalog sections (New Releases / 2026 Releases / Trending Now) ----------

/** Release year parsed from the trailing "(YYYY)" of a landing h1
 * ("Name (2024)"). Null when the title carries no plausible year. */
export function entryYear(e: RegistryEntry): number | null {
  const m = e.h1.match(/\((\d{4})\)\s*$/);
  if (!m) return null;
  const y = Number(m[1]);
  return y >= 1900 && y <= MAX_PLAUSIBLE_YEAR ? y : null;
}

/** "New Releases" wall — titles with a release year, newest first,
 * deterministic title tiebreak. Verified catalog fields only. */
export function newReleaseEntries(entries: RegistryEntry[], limit = 24): RegistryEntry[] {
  return entries
    .map((e) => ({ e, y: entryYear(e) }))
    .filter((x): x is { e: RegistryEntry; y: number } => x.y != null)
    .sort((a, b) => b.y - a.y || a.e.h1.localeCompare(b.e.h1))
    .slice(0, limit)
    .map((x) => x.e);
}

/** Exact release-year wall (the "2026 Releases" section). */
export function yearEntries(entries: RegistryEntry[], year: number, limit = 24): RegistryEntry[] {
  return entries
    .filter((e) => entryYear(e) === year)
    .sort((a, b) => a.h1.localeCompare(b.h1))
    .slice(0, limit);
}

/** "Trending Now" for series/dramas — the biggest libraries first (most
 * episodes), Latin-script titles only (public-wall norm, mirrors
 * featuredSeriesEntries). Long-running daily serials lead. */
export function trendingSeriesEntries(entries: RegistryEntry[], limit = 24): RegistryEntry[] {
  return entries
    .filter((e) => e.eps != null && e.eps > 0 && isBasicLatinTitle(e.h1))
    .sort((a, b) => b.eps! - a.eps! || a.h1.localeCompare(b.h1))
    .slice(0, limit);
}

/** "Trending Now" for movies — the freshest catalogue additions. The provider
 * assigns stream ids sequentially, so higher ids were uploaded more recently. */
export function trendingMovieEntries(entries: RegistryEntry[], limit = 24): RegistryEntry[] {
  return entries
    .filter((e) => e.movieId != null)
    .sort((a, b) => b.movieId! - a.movieId! || a.h1.localeCompare(b.h1))
    .slice(0, limit);
}

// ---------- page-side lookups ----------

function findBySlug(list: RegistryEntry[], slug: string): RegistryEntry | null {
  return list.find((e) => e.slug === slug) ?? null;
}

export const findMovieEntry = (slug: string) => findBySlug(buildRegistry().movies, slug);
export const findSeriesEntry = (slug: string) => findBySlug(buildRegistry().series, slug);
export const findDramaEntry = (slug: string) => findBySlug(buildRegistry().dramas, slug);
export const findChannelEntry = (slug: string) => findBySlug(buildRegistry().channels, slug);
export const findCategoryEntry = (slug: string) => findBySlug(buildRegistry().categories, slug);

/** Id-based lookups — used by the SPA deep-link shell to canonicalize
 * /movie/:id, /show/:id and /watch/:id onto their clean public routes. */
export const findMovieById = (id: number) =>
  buildRegistry().movies.find((e) => e.movieId === id) ?? null;
export const findSeriesById = (id: number) =>
  buildRegistry().series.find((e) => e.seriesId === id) ?? null;
export const findChannelById = (id: string) =>
  buildRegistry().channels.find((e) => e.channelId === id) ?? null;

export function getMovieRecord(id: number): MovieRec | null {
  return (
    (zeoDb()
      .prepare(`SELECT id, name, year, quality, lang, cat, ext, logo FROM movies WHERE id = ?`)
      .get(id) as MovieRec | undefined) ?? null
  );
}

export function getSeriesRecord(id: number): SeriesRec | null {
  const row = zeoDb()
    .prepare(`SELECT id, name, year, langs, eps, logo FROM series WHERE id = ?`)
    .get(id) as Omit<SeriesRec, "seasons"> | undefined;
  if (!row) return null;
  const seasons = (
    zeoDb()
      .prepare(`SELECT COUNT(DISTINCT season) AS s FROM episodes WHERE sid = ?`)
      .get(id) as { s: number }
  ).s;
  return { ...row, seasons: Math.max(1, seasons) };
}

export function getChannelRecord(id: string): ChannelRec | null {
  return loadChannels().find((c) => c.id === id) ?? null;
}

export function getCategoryMembers(key: string): RegistryEntry[] {
  return buildRegistry().channels.filter((e) =>
    (getChannelRecord(e.channelId!)?.categories ?? []).includes(key)
  );
}
