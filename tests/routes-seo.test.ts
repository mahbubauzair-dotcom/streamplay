/**
 * Public-routes SEO suite — regression + honesty guarantees for the
 * SEO-friendly routes migration (branch feat/seo-friendly-routes).
 *
 * Covers:
 *  1. Hash-router regression — every legacy bookmark route still parses.
 *  2. SPA shell wiring — playback/favorites/admin/SEO-audit views still wired.
 *  3. Favorites stay private + functional (store unit level).
 *  4. Registry honesty — real-data-only metadata, no stream/token leakage,
 *     unique titles/descriptions, self-referencing canonicals on the
 *     production origin, eligible channels only.
 *  5. Sitemap eligibility — public canonical routes only; no private,
 *     admin, personalized or hash URLs; no fabricated lastmod.
 *  6. Canonical + H1 fixes (Fix 1 / Fix 2) pinned at source level.
 *  7. JSON-LD safety — script content can never break out; no invented
 *     ratings/dates.
 *  8. Admin gate semantics unchanged (Bearer ADMIN_TOKEN exact match).
 *
 * Run: bun test  (data/zeo/zeo.db is materialized by scripts/ensure-zeodb.mjs
 * during build; run `node scripts/ensure-zeodb.mjs` first if missing).
 */
import { describe, test, expect, afterAll } from "bun:test"
import fs from "node:fs"
import path from "node:path"

import { parseHash, useStreamPlay } from "../src/lib/store"
import { parsePath, pathForRoute, matchAppPath } from "../src/lib/routes"
import {
  buildRegistry,
  findChannelEntry,
  findDramaEntry,
  findMovieEntry,
  getCategoryMembers,
  getChannelRecord,
  CATEGORY_MIN_MEMBERS,
} from "../src/lib/seo/registry"
import { auditMetadata } from "../src/lib/seo/metadata-audit"
import { jsonLdScript, movieLd, tvSeriesLd } from "../src/lib/seo/jsonld"
import { slugify, siteUrl, absoluteUrl } from "../src/lib/seo/site"
import sitemap from "../src/app/sitemap"
import { bearerTokenFrom } from "../src/lib/admin-auth"

const ROOT = path.join(import.meta.dir, "..")
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8")

// ---------------------------------------------------------------------------
// 1. Hash-router regression — legacy bookmarks must keep working
// ---------------------------------------------------------------------------

describe("hash router: legacy routes still parse", () => {
  test("home (empty / #/ / unknown) → home", () => {
    expect(parseHash("")).toEqual({ name: "home" })
    expect(parseHash("#/")).toEqual({ name: "home" })
    expect(parseHash("#/nonexistent")).toEqual({ name: "home" })
  })

  test("#/browse with and without query params", () => {
    expect(parseHash("#/browse")).toEqual({
      name: "browse",
      params: { q: "", country: "", category: "", lang: "", quality: "", sort: "relevance", verified: false },
    })
    expect(parseHash("#/browse?q=bbc&category=sports&verified=1")).toEqual({
      name: "browse",
      params: { q: "bbc", country: "", category: "sports", lang: "", quality: "", sort: "relevance", verified: true },
    })
  })

  test("#/watch/:id → watch (playback deep link)", () => {
    expect(parseHash("#/watch/AlJazeeraEnglish.en")).toEqual({ name: "watch", id: "AlJazeeraEnglish.en" })
  })

  test("#/favorites → favorites (private, localStorage-backed)", () => {
    expect(parseHash("#/favorites")).toEqual({ name: "favorites" })
  })

  test("#/movies with and without filters", () => {
    expect(parseHash("#/movies")).toEqual({
      name: "movies",
      params: { q: "", cat: "", lang: "", sort: "newest" },
    })
    expect(parseHash("#/movies?q=rio&cat=action&sort=az")).toEqual({
      name: "movies",
      params: { q: "rio", cat: "action", lang: "", sort: "az" },
    })
  })

  test("#/series with and without filters", () => {
    expect(parseHash("#/series")).toEqual({
      name: "series",
      params: { q: "", lang: "", sort: "az" },
    })
  })

  test("#/movie/:id and #/show/:id (VOD detail deep links)", () => {
    expect(parseHash("#/movie/42")).toEqual({ name: "movie", id: "42" })
    expect(parseHash("#/show/77?play=913")).toEqual({ name: "show", id: "77", play: "913" })
  })

  test("admin routes unchanged (operator-only)", () => {
    expect(parseHash("#/admin/streams")).toEqual({ name: "admin" })
    expect(parseHash("#/admin")).toEqual({ name: "admin" })
    expect(parseHash("#/admin/seo")).toEqual({ name: "seo" })
  })
})

// ---------------------------------------------------------------------------
// 2. SPA shell wiring — the migration must not detach any existing view
// ---------------------------------------------------------------------------

describe("SPA shell regression (source-level wiring)", () => {
  // The shell was extracted from page.tsx into its own component so both the
  // homepage document AND the server-rendered deep-link paths ([...sp]) can
  // mount it. page.tsx is now a thin wrapper (canonical link + AppShell).
  const shell = () => read("src/components/tv/app-shell.tsx")

  test("all views remain wired in the SPA shell", () => {
    const src = shell()
    for (const view of [
      "ViewHome", "ViewBrowse", "ViewWatch", "ViewFavorites",
      "ViewMovies", "ViewSeries", "ViewMovie", "ViewShow",
    ]) {
      expect(src).toContain(view)
    }
    // route conditionals still map views to the same hash routes
    for (const cond of [
      'route.name === "home"', 'route.name === "browse"', 'route.name === "watch"',
      'route.name === "favorites"', 'route.name === "movies"', 'route.name === "series"',
      'route.name === "movie"', 'route.name === "show"',
    ]) {
      expect(src).toContain(cond)
    }
  })

  test("admin views moved to the Bootstrap dashboard and hand off from the SPA", () => {
    // SPA shell no longer renders admin views; it redirects legacy routes
    const src = shell()
    expect(src).not.toContain('<ViewAdmin')
    expect(src).not.toContain('<ViewSeo')
    expect(src).not.toContain('<ViewIptv')
    expect(src).toContain('window.location.replace(target)')
    // ...and the /admin route segment mounts them behind the session gate
    const layout = read("src/app/admin/layout.tsx")
    expect(layout).toContain("AdminRoot")
    for (const page of [
      "src/app/admin/seo/page.tsx",
      "src/app/admin/streams/page.tsx",
      "src/app/admin/iptv/page.tsx",
      "src/app/admin/page.tsx",
    ]) {
      const p = read(page)
      expect(p).toContain("robots: { index: false, follow: false }")
    }
    expect(read("src/app/admin/seo/page.tsx")).toContain("<ViewSeo />")
    expect(read("src/app/admin/streams/page.tsx")).toContain("<ViewAdmin />")
    expect(read("src/app/admin/iptv/page.tsx")).toContain("<ViewIptv />")
  })

  test("admin area is noindex server-side (layout metadata)", () => {
    const layout = read("src/app/admin/layout.tsx")
    expect(layout).toContain("robots: { index: false, follow: false")
    // the deep-link metadata still noindexes any admin path that reaches the shell
    expect(read("src/lib/seo/shell-metadata.ts")).toContain("noindex")
  })

  test("deep-link catch-all only boots whitelisted app paths + route-aware noindex", () => {
    const src = read("src/app/[...sp]/page.tsx")
    expect(src).toContain("matchAppPath")
    expect(src).toContain("notFound()")
    // metadata is delegated to the route-aware helper (spec Parts 1 & 4):
    // entity deep links canonicalize onto clean routes; utility/private
    // paths stay noindex; unknown paths fall back to a blanket noindex.
    expect(src).toContain("metadataForShellPath")
    const helper = read("src/lib/seo/shell-metadata.ts")
    expect(helper).toContain('title: "My List | StreamPlay"')
    expect(helper).toContain('title: "SEO Management | StreamPlay"')
    expect(helper).toContain("robots: { index: false, follow: false }") // fallback
    expect(helper).toContain("follow: false") // private screens
    expect(helper).toContain("cleanPath: entry.url") // canonical hand-off
  })

  test("catch-all serves /admin/seo (real path, no hash)", () => {
    expect(matchAppPath("/admin/seo")).toBe(true)
    expect(matchAppPath("/admin")).toBe(true)
    expect(matchAppPath("/admin/streams")).toBe(true)
    expect(matchAppPath("/favorites")).toBe(true)
    expect(matchAppPath("/series")).toBe(true)
    expect(matchAppPath("/watch/CNN.us")).toBe(true)
    expect(matchAppPath("/movie/42")).toBe(true)
    expect(matchAppPath("/show/77")).toBe(true)
    // SEO pages own these paths — never boot the shell from the catch-all
    expect(matchAppPath("/browse")).toBe(false)
    expect(matchAppPath("/movies")).toBe(false)
    expect(matchAppPath("/privacy-policy")).toBe(false)
    expect(matchAppPath("/totally-made-up")).toBe(false)
    expect(matchAppPath("/watch")).toBe(false) // needs an id
  })

  test("parsePath parity with parseHash for path-mappable routes", () => {
    expect(parsePath("/", "")).toEqual({ name: "home" })
    expect(parsePath("/watch/CNN.us", "")).toEqual({ name: "watch", id: "CNN.us" })
    expect(parsePath("/movie/42", "")).toEqual({ name: "movie", id: "42" })
    expect(parsePath("/show/77", "?play=913")).toEqual({ name: "show", id: "77", play: "913" })
    expect(parsePath("/favorites", "")).toEqual({ name: "favorites" })
    expect(parsePath("/admin/seo", "")).toEqual({ name: "seo" })
    expect(parsePath("/admin", "")).toEqual({ name: "admin" })
    expect(parsePath("/series", "?q=rio&sort=newest")).toEqual({
      name: "series",
      params: { q: "rio", lang: "", sort: "newest" },
    })
    // not app views → null (catch-all turns these into real 404s)
    expect(parsePath("/browse", "")).toBe(null)
    expect(parsePath("/movies", "")).toBe(null)
    expect(parsePath("/junk", "")).toBe(null)
  })

  test("pathForRoute: clean URLs for free routes, hash preserved for SEO-owned routes", () => {
    expect(pathForRoute({ name: "watch", id: "CNN.us" })).toBe("/watch/CNN.us")
    expect(pathForRoute({ name: "favorites" })).toBe("/favorites")
    expect(pathForRoute({ name: "seo" })).toBe("/admin/seo")
    expect(pathForRoute({ name: "show", id: "77", play: "913" })).toBe("/show/77?play=913")
    expect(pathForRoute({ name: "home" })).toBe(null)
    expect(pathForRoute({ name: "browse", params: { q: "", country: "", category: "", lang: "", quality: "", sort: "relevance", verified: false } })).toBe(null)
    expect(pathForRoute({ name: "movies", params: { q: "", cat: "", lang: "", sort: "newest" } })).toBe(null)
  })
})

// ---------------------------------------------------------------------------
// 3. Favorites: private + functional (unit level)
// ---------------------------------------------------------------------------

describe("favorites store behavior", () => {
  const probe = `test-fav-${Date.now()}`

  afterAll(() => {
    useStreamPlay.setState({ favs: useStreamPlay.getState().favs.filter((f) => f !== probe) })
  })

  test("toggleFav adds then removes; isFav reflects state", () => {
    const s = useStreamPlay.getState()
    expect(s.isFav(probe)).toBe(false)
    s.toggleFav(probe)
    expect(useStreamPlay.getState().isFav(probe)).toBe(true)
    useStreamPlay.getState().toggleFav(probe)
    expect(useStreamPlay.getState().isFav(probe)).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// 4. Registry honesty — metadata from verified catalog data only
// ---------------------------------------------------------------------------

describe("SEO registry (single source of truth)", () => {
  const reg = buildRegistry()

  test("landings: exactly the approved public set, in order", () => {
    expect(reg.landings.map((l) => l.url)).toEqual([
      "/", "/movies/", "/webseries/", "/live-tv/", "/browse/", "/drama/",
    ])
  })

  test("every entry has title/description/H1 of sane length", () => {
    for (const e of reg.all) {
      // identity-preserving: long catalog names keep the full title (Google
      // display-truncates) — measured catalog max is ~123 chars
      expect(e.title.length).toBeGreaterThan(5)
      expect(e.title.length).toBeLessThanOrEqual(130)
      expect(e.description.length).toBeGreaterThan(30)
      expect(e.description.length).toBeLessThanOrEqual(320)
      expect(e.h1.length).toBeGreaterThan(0)
    }
  })

  test("canonicals: absolute, https, production origin, self-referencing, fragment-free", () => {
    for (const e of reg.all) {
      const u = new URL(e.canonical)
      expect(u.protocol).toBe("https:")
      expect(u.origin).toBe(siteUrl())
      expect(`${u.pathname}${u.search}`).toBe(e.url)
      expect(u.hash).toBe("")
    }
    // Fix 1: the homepage canonical is exactly the bare production origin URL
    expect(reg.landings[0].canonical).toBe(`${siteUrl()}/`)
  })

  test("no stream URLs, tokens or provider sources leak into registry metadata", () => {
    const blob = JSON.stringify(reg)
    for (const forbidden of [
      "m3u8", ".mpd", "/api/stream-proxy", "/api/zeo/vod", "Bearer ",
      "ADMIN_TOKEN", "token=", "password", '"sources"',
    ]) {
      expect(blob).not.toContain(forbidden)
    }
    expect(blob).not.toContain("http://")
  })

  test("detail slugs are unique and URL-shaped (movies)", () => {
    const slugs = reg.movies.map((m) => m.slug!)
    expect(new Set(slugs).size).toBe(slugs.length)
    for (const s of slugs.slice(0, 50)) {
      expect(new RegExp(`^/movies/${s}/$`).test(findMovieEntry(s)!.url)).toBe(true)
    }
  })

  test("channel pages only exist for verified channels with full data", () => {
    expect(reg.channels.length).toBeGreaterThan(0)
    for (const e of reg.channels) {
      expect(e.kind).toBe("channel")
      expect(e.indexable).toBe(true)
      const rec = getChannelRecord(e.channelId!)
      expect(rec).not.toBeNull()
      expect(rec!.verified).toBe(1) // eligibility gate: verified channels only
      expect(rec!.logo).not.toBe("")
      expect(rec!.categories.length).toBeGreaterThan(0)
      expect(rec!.name.trim().length).toBeGreaterThanOrEqual(3)
    }
  })

  test("category pages meet the minimum member threshold", () => {
    expect(reg.categories.length).toBeGreaterThan(0)
    for (const c of reg.categories) {
      expect(getCategoryMembers(c.categoryKey!).length).toBeGreaterThanOrEqual(CATEGORY_MIN_MEMBERS)
    }
  })

  test("eligible counts are realistic and non-zero", () => {
    expect(reg.counts.moviesEligible).toBeGreaterThan(0)
    expect(reg.counts.seriesEligible).toBeGreaterThan(0)
    expect(reg.counts.channelsEligible).toBeGreaterThan(0)
    expect(reg.counts.channelsEligible).toBeLessThanOrEqual(reg.counts.channelsTotal)
    expect(reg.counts.categoriesEligible).toBeGreaterThan(0)
  })

  test("unknown slugs resolve to notFound (real 404 path)", () => {
    expect(findMovieEntry("this-movie-does-not-exist-999999")).toBeNull()
    expect(findChannelEntry("no-such-channel-xyz")).toBeNull()
  })
})

// ---------------------------------------------------------------------------
// 4b. Drama registry — Indian/Pakistani daily dramas section
// ---------------------------------------------------------------------------

describe("SEO registry — drama section", () => {
  const reg = buildRegistry()
  const tiers = [
    reg.dramaTiers.dailySoaps,
    reg.dramaTiers.hindiShows,
    reg.dramaTiers.pakistani,
    reg.dramaTiers.indianSeries,
  ]

  test("drama tiers are populated (catalog has Indian/Pakistani dramas)", () => {
    expect(reg.dramaTiers.dailySoaps.length).toBeGreaterThan(0)
    expect(reg.dramaTiers.pakistani.length).toBeGreaterThan(0)
    expect(reg.counts.dramasEligible).toBeGreaterThan(0)
  })

  test("tiers are disjoint — no title appears in two tiers", () => {
    const seen = new Set<string>()
    for (const tier of tiers) {
      for (const e of tier) {
        const k = e.title.replace(/\s+/g, " ").trim().toLowerCase()
        expect(seen.has(k)).toBe(false)
        seen.add(k)
      }
    }
  })

  test("each tier is sorted by episode count descending (daily-drama priority)", () => {
    for (const tier of tiers) {
      for (let i = 1; i < tier.length; i++) {
        const prev = tier[i - 1].eps ?? 0
        const cur = tier[i].eps ?? 0
        expect(prev).toBeGreaterThanOrEqual(cur)
      }
    }
  })

  test("drama-exclusive entries use /drama/ URLs; shared ones reuse /webseries/ canonicals", () => {
    const seriesIds = new Set(reg.series.map((e) => e.seriesId))
    for (const e of reg.dramas) {
      expect(e.url.startsWith("/drama/")).toBe(true)
      // never duplicates a published webseries canonical
      expect(seriesIds.has(e.seriesId)).toBe(false)
      expect(findDramaEntry(e.slug!)).toBe(e)
    }
    // entries inside tiers but not in reg.dramas must be webseries canonicals
    for (const tier of tiers) {
      for (const e of tier) {
        if (!reg.dramas.includes(e)) {
          expect(e.url.startsWith("/webseries/")).toBe(true)
        }
      }
    }
  })

  test("drama entries carry verified episode data and posters", () => {
    for (const e of reg.dramas) {
      expect(e.eps).toBeGreaterThan(0)
      expect(e.ogImage).not.toBeNull()
    }
  })

  test("star daily soaps are present (Yeh Rishta Kya Kehlata Hai)", () => {
    const all = tiers.flat()
    expect(all.some((e) => e.h1.startsWith("Yeh Rishta Kya Kehlata Hai"))).toBe(true)
    expect(all.some((e) => e.h1.startsWith("Kumkum Bhagya"))).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// 5. Metadata audit — uniqueness & template hygiene across all public URLs
// ---------------------------------------------------------------------------

describe("metadata duplicate audit", () => {
  const audit = auditMetadata()

  test("zero duplicate titles / descriptions / missing / template leaks", () => {
    expect(audit.summary.duplicateTitles).toBe(0)
    expect(audit.summary.duplicateDescriptions).toBe(0)
    expect(audit.summary.missingTitles).toBe(0)
    expect(audit.summary.missingDescriptions).toBe(0)
    expect(audit.summary.unresolvedVariables).toBe(0)
    expect(audit.summary.wrongHostnames).toBe(0)
    expect(audit.summary.canonicalConflicts).toBe(0)
  })

  test("no detail page inherits the homepage title", () => {
    expect(audit.issues.filter((i) => i.code === "inherited-homepage-metadata")).toEqual([])
  })

  test("fact-derived movie/series copy is flagged for editorial review", () => {
    // the honesty mechanism itself must stay in place: every detail entry
    // carries exactly one of the two provenance warnings — either the
    // fact-only copy needs editorial review, or the synopsis came from TMDB
    // and is attributed as third-party metadata (see data/tmdb/enrich.json)
    const reg = buildRegistry()
    const flagged = [...reg.movies, ...reg.series].every((e) =>
      e.warnings.some((w) => w.includes("editorial review") || w.includes("synopsis from TMDB"))
    )
    const tmdbCount = [...reg.movies, ...reg.series].filter((e) =>
      e.warnings.some((w) => w.includes("synopsis from TMDB"))
    ).length
    expect(flagged).toBe(true)
    expect(tmdbCount).toBeGreaterThan(0) // the cache actually wired through
  })
})

// ---------------------------------------------------------------------------
// 6. Sitemap eligibility — public canonical routes only
// ---------------------------------------------------------------------------

describe("sitemap.xml", () => {
  const entries = sitemap()

  test("contains the six canonical landings", () => {
    const urls = entries.map((e) => e.url)
    for (const path of ["/", "/movies/", "/webseries/", "/live-tv/", "/browse/", "/drama/"]) {
      expect(urls).toContain(`${siteUrl()}${path}`)
    }
  })

  test("excludes admin, favorites, watch/session, API and hash URLs", () => {
    const blob = JSON.stringify(entries)
    for (const forbidden of ["/admin", "favorites", "#/", "/watch/", "/api/", "/movie/", "/show/"]) {
      expect(blob).not.toContain(forbidden)
    }
  })

  test("every URL is an absolute https URL on the production origin", () => {
    for (const e of entries) {
      const u = new URL(e.url)
      expect(u.protocol).toBe("https:")
      expect(u.origin).toBe(siteUrl())
    }
  })

  test("no fabricated lastmod", () => {
    expect(JSON.stringify(entries)).not.toContain("lastModified")
    expect(JSON.stringify(entries)).not.toContain("lastmod")
  })
})

// ---------------------------------------------------------------------------
// 7. Fix 1 + Fix 2 pinned at source level (canonical + H1 count)
// ---------------------------------------------------------------------------

describe("canonical + H1 regression guards", () => {
  test("root canonical rendered on the SPA document only (single canonical everywhere)", () => {
    const layout = read("src/app/layout.tsx")
    const page = read("src/app/page.tsx")
    // Next's metadata normalizer strips the trailing slash from the bare
    // origin, so the root canonical is rendered as an explicit <link> in the
    // SPA home client shell (home-shell.tsx) — NOT in the root layout, which
    // would duplicate the canonical on every public SEO page.
    const homeShell = read("src/app/home-shell.tsx")
    expect(homeShell).toContain('<link rel="canonical" href={absoluteUrl("/")} />')
    expect(page).toContain("home-shell")
    expect(layout).not.toContain('<link rel="canonical"')
    expect(layout).not.toContain("alternates: { canonical")
  })

  test("hero components no longer render <h1> (single-H1 homepage)", () => {
    expect(read("src/components/home/hero.tsx")).not.toContain("<h1")
    expect(read("src/components/tv/hero-carousel.tsx")).not.toContain("<h1")
  })

  test("homepage has exactly one visible <h1>", () => {
    const src = read("src/components/views/view-home.tsx")
    expect(src.split("<h1").length - 1).toBe(1)
    expect(src).toContain("Discover Movies, Series &amp; Live TV")
  })

  test("public SEO pages link real crawlable anchors from the app chrome", () => {
    const navbar = read("src/components/tv/navbar.tsx")
    for (const href of ['href="/live-tv/"', 'href="/movies/"', 'href="/webseries/"']) {
      expect(navbar).toContain(href)
    }
    const footer = read("src/components/tv/footer.tsx")
    expect(footer).toContain('href="/movies/"')
    expect(footer).toContain('href="/webseries/"')
  })
})

// ---------------------------------------------------------------------------
// 8. JSON-LD safety + no invented facts
// ---------------------------------------------------------------------------

describe("JSON-LD builders", () => {
  test("script content cannot break out of the ld+json block", () => {
    const { __html } = jsonLdScript({ name: '</script><script>alert(1)</script>' })
    expect(__html).not.toContain("</script>")
    expect(__html).toContain("\\u003c")
  })

  test("movie/series LD carry no ratings, dates or availability claims", () => {
    const m = JSON.stringify(movieLd({ name: "X", year: 2020, description: "d", image: null, url: "u", genre: null }))
    const s = JSON.stringify(tvSeriesLd({ name: "Y", description: "d", image: null, url: "u", numberOfEpisodes: 3 }))
    for (const blob of [m, s]) {
      for (const forbidden of ["aggregateRating", "datePublished", "releaseYear", "contentRating", "dateCreated"]) {
        expect(blob).not.toContain(forbidden)
      }
    }
  })
})

// ---------------------------------------------------------------------------
// 9. URL helpers + admin gate semantics
// ---------------------------------------------------------------------------

describe("site URL helpers", () => {
  test("slugify is deterministic and URL-safe", () => {
    expect(slugify("Ál Jazeera News! 24/7")).toBe("al-jazeera-news-24-7")
    expect(slugify("   --Weird__Title--   ")).toBe("weird-title")
  })

  test("siteUrl is an https origin; absoluteUrl joins correctly", () => {
    expect(siteUrl()).toMatch(/^https:\/\/[a-z0-9.-]+$/)
    expect(absoluteUrl("/browse/")).toBe(`${siteUrl()}/browse/`)
  })
})

describe("admin gate (Supabase session auth)", () => {
  test("Bearer extraction: valid scheme accepted, everything else rejected", () => {
    const mk = (h?: string) =>
      bearerTokenFrom({ headers: new Headers(h ? { authorization: h } : {}) } as never)
    expect(mk("Bearer testtoken123")).toBe("testtoken123")
    expect(mk("bearer testtoken123")).toBe("testtoken123") // case-insensitive scheme
    expect(mk("Bearer wrong")).toBe("wrong")
    expect(mk("Basic dXNlcjpwYXNz")).toBe(null) // non-Bearer scheme never accepted
    expect(mk(undefined)).toBe(null)
  })

  test("no static shared token exists — ADMIN_TOKEN must never authenticate", async () => {
    // Regression guard for the retired ADMIN_TOKEN system: the gate has no
    // static-token path at all; verifyAdminAccessToken (network-injected in
    // tests/admin-auth.test.ts) is the ONLY way in.
    process.env.ADMIN_TOKEN = "testtoken123"
    try {
      const mod = await import("../src/lib/admin-auth")
      expect(typeof (mod as Record<string, unknown>).adminTokenOk).toBe("undefined")
      // with a token but auth backend unconfigured → null (never fail-open)
      const saved = [process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY]
      delete process.env.NEXT_PUBLIC_SUPABASE_URL
      delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      try {
        expect(await mod.verifyAdminAccessToken("testtoken123")).toBe(null)
      } finally {
        if (saved[0] !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = saved[0]
        if (saved[1] !== undefined) process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = saved[1]
      }
    } finally {
      delete process.env.ADMIN_TOKEN
    }
  })
})
