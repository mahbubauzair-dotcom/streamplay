/**
 * SEO metadata editor + overrides suite (spec Parts 1–4, 11, 12).
 *
 * Covers:
 *  1. Approved editorial copy — the five landing entries carry the approved
 *     titles/descriptions verbatim (never sample text).
 *  2. Dynamic metadata patterns — movie/series/channel/category titles follow
 *     the approved patterns with NO literal template tokens anywhere.
 *  3. Override validation — template tokens rejected, origin-locked
 *     canonicals, robots whitelist, editorial length caps.
 *  4. Effective metadata merge — manual override wins; partial overrides
 *     fall back per-field; store-unavailable degrades to generated.
 *  5. Shell metadata (canonical strategy) — entity deep links hand off to
 *     clean routes; utility screens noindex; unknown paths blanket noindex.
 *  6. Scan comparability — "improved from" only between completed,
 *     same-scope scans.
 *  7. Authorization — every new admin SEO endpoint re-checks the admin token.
 *  8. Bulk tool — apply requires confirm:true (source-level pin).
 *
 * Run: bun test tests/seo-editor-metadata.test.ts
 */
import { describe, test, expect, afterEach } from "bun:test"
import fs from "node:fs"
import path from "node:path"

import { buildRegistry } from "../src/lib/seo/registry"
import {
  validateOverrideInput,
  applyOverride,
  generatedEffective,
} from "../src/lib/seo/effective-metadata"
import { metadataForShellPath, shellMetadataFor } from "../src/lib/seo/shell-metadata"
import { comparableDelta, type Scan } from "../src/components/views/view-seo"
import { validateCriteria } from "../src/lib/seo/gsc"

const ROOT = path.join(import.meta.dir, "..")
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8")

// ---------------------------------------------------------------------------
// 1. Approved editorial copy (verbatim)
// ---------------------------------------------------------------------------

describe("approved copy: landing metadata", () => {
  const reg = buildRegistry()
  const landing = (url: string) => reg.landings.find((l) => l.url === url)!

  test("HOME", () => {
    const l = landing("/")
    expect(l.title).toBe("StreamPlay | Discover Movies, Series & Live TV")
    expect(l.description).toBe(
      "Explore movies, web series and live TV on StreamPlay. Browse entertainment categories, discover titles and find your next watch in one place."
    )
    expect(l.focusKeyword).toBe("movies, series and live TV")
  })

  test("MOVIES", () => {
    const l = landing("/movies/")
    expect(l.title).toBe("Explore Movies by Category & Language | StreamPlay")
    expect(l.description).toBe(
      "Explore the StreamPlay movie catalogue by category, language and release year. View movie details and check viewing availability in the StreamPlay app."
    )
    expect(l.focusKeyword).toBe("explore movies")
  })

  test("WEBSERIES", () => {
    const l = landing("/webseries/")
    expect(l.title).toBe("Discover Web Series & TV Shows | StreamPlay")
    expect(l.description).toBe(
      "Explore the StreamPlay web series catalogue by language, season count and release year. View series details and check viewing availability in the StreamPlay app."
    )
    expect(l.focusKeyword).toBe("discover web series")
  })

  test("LIVE TV", () => {
    const l = landing("/live-tv/")
    expect(l.title).toBe("Live TV Channels Online | News, Sports & Entertainment | StreamPlay")
    expect(l.description).toBe(
      "Explore live TV channels online on StreamPlay. Browse news, sports, entertainment, movies and music channels by category and country."
    )
    expect(l.focusKeyword).toBe("live TV channels online")
  })

  test("WATCH / BROWSE", () => {
    const l = landing("/browse/")
    expect(l.title).toBe("Browse Movies, Series & Live TV | StreamPlay")
    expect(l.description).toBe(
      "Browse StreamPlay's entertainment catalogue to explore movies, series and live channels. Find titles and discover what interests you."
    )
  })

  test("approved copy is actually wired into the pages (not just registry)", () => {
    // movies page must consume the registry landing (override-aware pipeline)
    expect(read("src/app/movies/page.tsx")).toContain("publicPageMetadata(buildRegistry().landings[ENTRY_INDEX])")
    expect(read("src/app/webseries/page.tsx")).toContain("publicPageMetadata(buildRegistry().landings[ENTRY_INDEX])")
    expect(read("src/app/live-tv/page.tsx")).toContain("publicPageMetadata(buildRegistry().landings[ENTRY_INDEX])")
    expect(read("src/app/browse/page.tsx")).toContain("publicPageMetadata(buildRegistry().landings[ENTRY_INDEX])")
    expect(read("src/app/page.tsx")).toContain("publicPageMetadata(buildRegistry().landings[0])")
  })

  test("legal pages use the approved copy", () => {
    expect(read("src/app/terms-of-service/page.tsx")).toContain('"Terms of Service | StreamPlay"')
    expect(read("src/app/terms-of-service/page.tsx")).toContain(
      "Read the StreamPlay Terms of Service to understand the conditions for using the website, account responsibilities and applicable service policies."
    )
    expect(read("src/app/privacy-policy/page.tsx")).toContain('"Privacy Policy | StreamPlay"')
    expect(read("src/app/privacy-policy/page.tsx")).toContain(
      "Read StreamPlay's Privacy Policy to learn how personal information is collected, used and handled, and how to contact us with privacy questions."
    )
  })

  test("browse page surfaces movies AND series (description is truthful)", () => {
    const src = read("src/app/browse/page.tsx")
    expect(src).toContain("Featured movies")
    expect(src).toContain("Featured series")
    expect(src).toContain("reg.movies.slice(0, 12)")
    expect(src).toContain("reg.series.slice(0, 12)")
  })
})

// ---------------------------------------------------------------------------
// 2. Dynamic metadata patterns
// ---------------------------------------------------------------------------

describe("dynamic metadata patterns", () => {
  const reg = buildRegistry()

  test("movie titles: {title} ({year}) | StreamPlay — year omitted when unknown", () => {
    const withYear = reg.movies.find((m) => /\(\d{4}\) \| StreamPlay$/.test(m.title))
    expect(withYear).toBeDefined()
    const noYear = reg.movies.find((m) => !/\(\d{4}\)/.test(m.title))
    // every movie title either ends with "(year) | StreamPlay" (known year)
    // or "… | StreamPlay" without a fabricated year
    for (const m of [withYear, noYear]) {
      if (!m) continue
      expect(m.title.endsWith("| StreamPlay")).toBe(true)
      expect(m.title).not.toContain("Watch ")
      expect(m.title).not.toContain("on StreamPlay |")
    }
  })

  test("series titles use '– Series & Episodes' only with episode data", () => {
    for (const s of reg.series.slice(0, 200)) {
      expect(s.title).toContain("– Series")
      if (s.eps && s.eps > 0) expect(s.title).toContain("Episodes | StreamPlay")
      else expect(s.title).not.toContain("& Episodes")
    }
  })

  test("channel titles follow '{name} – Live TV | StreamPlay'", () => {
    for (const c of reg.channels.slice(0, 200)) {
      expect(c.title).toContain("– Live TV | StreamPlay")
      expect(c.title).not.toContain("Watch Live on StreamPlay")
    }
  })

  test("category titles name only the media type present (live TV channels)", () => {
    for (const c of reg.categories.slice(0, 50)) {
      expect(c.title).toMatch(/Live TV Channels \| StreamPlay$/)
      expect(c.title).not.toContain("Watch Free")
    }
  })

  test("no literal template tokens in ANY published metadata", () => {
    const varRe = /\{\{\s*[\w.]+\s*\}\}|\{[a-z_][a-z0-9_]*\}/i
    for (const e of reg.all) {
      expect(varRe.test(e.title)).toBe(false)
      expect(varRe.test(e.description)).toBe(false)
    }
  })

  test("no playability promises in generated copy", () => {
    for (const e of reg.channels) {
      expect(e.description).not.toContain("Watch now")
      expect(e.description).not.toContain("Watch live")
    }
  })
})

// ---------------------------------------------------------------------------
// 3. Override validation
// ---------------------------------------------------------------------------

describe("override validation", () => {
  const ok = { url: "https://stream.playbeatdigital.store/movies/" }

  test("rejects template tokens", () => {
    const r = validateOverrideInput({ ...ok, title: "{movie_title} on StreamPlay" })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.errors.join(" ")).toContain("template token")
  })

  test("rejects off-origin canonical and url", () => {
    const r1 = validateOverrideInput({ ...ok, canonical: "https://evil.example/x/" })
    expect(r1.ok).toBe(false)
    const r2 = validateOverrideInput({ url: "https://evil.example/" })
    expect(r2.ok).toBe(false)
  })

  test("rejects robots outside the whitelist", () => {
    const r = validateOverrideInput({ ...ok, robots: "follow, noodp" })
    expect(r.ok).toBe(false)
  })

  test("rejects over-long editorial text", () => {
    const r = validateOverrideInput({ ...ok, title: "T".repeat(200) })
    expect(r.ok).toBe(false)
  })

  test("accepts a valid override and normalizes whitespace", () => {
    const r = validateOverrideInput({
      ...ok,
      title: "  Manual   Title  ",
      description: "A hand-written description.",
      focusKeyword: "manual",
      relatedKeywords: ["a", "", "b"],
      robots: "noindex, follow",
    })
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.normalized.title).toBe("Manual Title")
      expect(r.normalized.relatedKeywords).toEqual(["a", "b"])
      expect(r.normalized.robots).toBe("noindex, follow")
    }
  })
})

// ---------------------------------------------------------------------------
// 4. Effective metadata merge
// ---------------------------------------------------------------------------

describe("effective metadata merge", () => {
  const reg = buildRegistry()
  const entry = reg.landings[0]
  const row = (extra: Record<string, unknown>) => ({
    url: entry.canonical,
    title: null,
    description: null,
    focus_keyword: null,
    related_keywords: [],
    canonical: null,
    robots: "",
    og_title: null,
    og_description: null,
    og_image: null,
    updated_at: "2026-10-16T00:00:00Z",
    updated_by: "admin",
    ...extra,
  })

  test("full override wins and is labeled manual", () => {
    const eff = applyOverride(entry, row({ title: "Manual title", description: "Manual description." }))
    expect(eff.source).toBe("manual")
    expect(eff.title).toBe("Manual title")
    expect(eff.description).toBe("Manual description.")
    expect(eff.updatedAt).toBe("2026-10-16T00:00:00Z")
  })

  test("partial override falls back per-field", () => {
    const eff = applyOverride(entry, row({ title: "Only a title" }))
    expect(eff.source).toBe("partial-override")
    expect(eff.title).toBe("Only a title")
    expect(eff.description).toBe(entry.description) // generated fallback
  })

  test("generated baseline carries no override fields", () => {
    const eff = generatedEffective(entry)
    expect(eff.source).toBe("generated")
    expect(eff.title).toBe(entry.title)
    expect(eff.ogTitle).toBeNull()
  })

  test("editorial length warnings are advisory, not rejections", () => {
    const eff = applyOverride(entry, row({ title: "Too long".repeat(30) }))
    expect(eff.warnings.some((w) => w.includes("title length"))).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// 5. Shell metadata (canonical strategy)
// ---------------------------------------------------------------------------

describe("shell metadata canonical strategy", () => {
  test("entity deep links canonicalize onto clean routes", () => {
    const reg = buildRegistry()
    const series = reg.series[0]
    const meta = shellMetadataFor(`/show/${series.seriesId}`)
    expect(meta.kind).toBe("entity")
    if (meta.kind === "entity") {
      expect(meta.cleanPath).toBe(series.url)
      expect(meta.entry.title).toBe(series.title)
    }
    const md = metadataForShellPath(`/show/${series.seriesId}`)
    expect(md.alternates?.canonical).toBe(series.url)
    expect((md.robots as { index: boolean }).index).toBe(true)
  })

  test("watch deep link canonicalizes to the channel page", () => {
    const reg = buildRegistry()
    const channel = reg.channels[0]
    const meta = shellMetadataFor(`/watch/${encodeURIComponent(channel.channelId!)}`)
    expect(meta.kind).toBe("entity")
    if (meta.kind === "entity") expect(meta.cleanPath).toBe(channel.url)
  })

  test("unknown entity ids fall back to noindex (never soft-200 fabricated metadata)", () => {
    const meta = shellMetadataFor("/show/999999999")
    expect(meta.kind).toBe("fallback")
    const md = metadataForShellPath("/show/999999999")
    expect((md.robots as { index: boolean }).index).toBe(false)
  })

  test("utility screens get usable titles + noindex", () => {
    const cases: [string, string][] = [
      ["/favorites", "My List | StreamPlay"],
      ["/admin/seo", "SEO Management | StreamPlay"],
      ["/admin/streams", "Stream Administration | StreamPlay"],
      ["/admin/iptv", "Connections Administration | StreamPlay"],
    ]
    for (const [path, title] of cases) {
      const meta = shellMetadataFor(path)
      expect(meta.kind).toBe("utility")
      if (meta.kind === "utility") {
        expect(meta.title).toBe(title)
        expect(meta.follow).toBe(false)
      }
      const md = metadataForShellPath(path)
      expect((md.robots as { index: boolean }).index).toBe(false)
      expect(md.title).toBe(title)
    }
  })

  test("/series consolidates onto the webseries directory", () => {
    const meta = shellMetadataFor("/series")
    expect(meta.kind).toBe("utility")
    const md = metadataForShellPath("/series")
    // consolidated view: noindex so the clean page owns indexing
    expect((md.robots as { index: boolean }).index).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// 6. Scan comparability (spec Part 11)
// ---------------------------------------------------------------------------

describe("scan comparison comparability", () => {
  const scan = (over: Partial<Scan> = {}): Scan => ({
    id: "s",
    origin: "https://stream.playbeatdigital.store",
    started_at: "2026-10-16T00:00:00Z",
    finished_at: "2026-10-16T00:01:00Z",
    status: "complete",
    duration_ms: 1000,
    pages_crawled: 10,
    truncated: false,
    counts: { high: 2, medium: 3, low: 4, scope: "quick" },
    robots_found: true,
    sitemap_found: true,
    ...over,
  })

  test("same scope + complete → delta label", () => {
    const now = scan({ counts: { high: 1, medium: 3, low: 4, scope: "quick" } })
    expect(comparableDelta(now, scan())).toBe("vs previous same-scope scan: high ↓1")
  })

  test("different scope → NO comparison", () => {
    const now = scan({ counts: { high: 1, medium: 3, low: 4, scope: "inventory:movie" } })
    expect(comparableDelta(now, scan())).toBeUndefined()
  })

  test("missing scope markers (older scans) → NO comparison", () => {
    const now = scan({ counts: { high: 1, medium: 3, low: 4 } })
    expect(comparableDelta(now, scan({ counts: { high: 9, medium: 9, low: 9 } }))).toBeUndefined()
  })

  test("incomplete scans → NO comparison", () => {
    const now = scan({ status: "partial" })
    expect(comparableDelta(now, scan())).toBeUndefined()
  })

  test("identical counts → explicit 'same as' label", () => {
    expect(comparableDelta(scan(), scan())).toBe("same as previous same-scope scan")
  })
})

// ---------------------------------------------------------------------------
// 7. Authorization on every new endpoint
// ---------------------------------------------------------------------------

describe("admin gate wiring (source-level)", () => {
  const endpoints = [
    "src/app/api/admin/seo/metadata/route.ts",
    "src/app/api/admin/seo/metadata/bulk/route.ts",
    "src/app/api/admin/seo/gsc/properties/route.ts",
    "src/app/api/admin/seo/gsc/report/route.ts",
    "src/app/api/admin/seo/gsc/inspect/route.ts",
    "src/app/api/admin/seo/gsc/sitemaps/route.ts",
  ]

  for (const ep of endpoints) {
    test(`${ep} re-checks admin authorization in every method`, () => {
      const src = read(ep)
      // count export async function methods vs requireAdmin gates
      const methods = (src.match(/export async function (GET|POST|PUT|DELETE)/g) ?? []).length
      const guards = (src.match(/await requireAdmin\(req\)/g) ?? []).length
      expect(methods).toBeGreaterThan(0)
      expect(guards).toBeGreaterThanOrEqual(methods)
    })
  }

  test("google-verify: GET is public, POST/DELETE are super-admin gated", () => {
    const src = read("src/app/api/admin/seo/google-verify/route.ts")
    expect(src).toContain("export async function GET(req: NextRequest)")
    expect(src).toContain("export async function POST(req: NextRequest)")
    expect(src).toContain("export async function DELETE(req: NextRequest)")
    expect((src.match(/await requireSuperAdmin\(req\)/g) ?? []).length).toBe(2)
    expect((src.match(/await requireAdmin\(req\)/g) ?? []).length).toBe(0)
    // strict filename shape — no arbitrary file serving
    expect(src).toContain("/^google[a-zA-Z0-9_-]+\\.html$/")
  })

  test("gsc: GET admin-level; POST/PUT/DELETE (connection mgmt) super-admin only", () => {
    const src = read("src/app/api/admin/seo/gsc/route.ts")
    expect((src.match(/await requireAdmin\(req\)/g) ?? []).length).toBe(1)
    expect((src.match(/await requireSuperAdmin\(req\)/g) ?? []).length).toBe(3)
  })

  test("no legacy ADMIN_TOKEN auth remains anywhere in admin code", () => {
    const offenderList: string[] = []
    const scan = (dir: string) => {
      const abs = path.join(ROOT, dir)
      if (!fs.existsSync(abs)) return
      for (const entry of fs.readdirSync(abs, { withFileTypes: true, recursive: true })) {
        if (!entry.isFile() || !/\.(ts|tsx)$/.test(entry.name)) continue
        if (entry.name.endsWith(".test.ts")) continue
        const rel = path.join(entry.parentPath ?? entry.path, entry.name)
        if (rel.endsWith("lib/admin-auth.ts")) continue // documents the removal
        const content = fs.readFileSync(rel, "utf8")
        if (/adminTokenOk|ADMIN_TOKEN/.test(content)) offenderList.push(rel)
      }
    }
    scan("src/app/api/admin")
    scan("src/lib")
    expect(offenderList).toEqual([])
  })
})

// ---------------------------------------------------------------------------
// 8. Bulk tool honesty
// ---------------------------------------------------------------------------

describe("bulk tool", () => {
  test("apply requires confirm:true (source-level)", () => {
    const src = read("src/app/api/admin/seo/metadata/bulk/route.ts")
    expect(src).toContain('if (body.confirm !== true)')
    expect(src).toContain("eff.source !== \"generated\"") // manual work preserved
    expect(src).toContain("nothing is written until you apply")
  })

  test("override storage unavailability is surfaced, never hidden (source-level)", () => {
    const src = read("src/app/api/admin/seo/metadata/route.ts")
    expect(src).toContain("overrideStoreAvailable")
    expect(src).toContain("schema-seo-metadata.sql")
  })
})

// ---------------------------------------------------------------------------
// GSC report criteria validation
// ---------------------------------------------------------------------------

describe("GSC report criteria validation", () => {
  test("accepts a valid criteria set", () => {
    const r = validateCriteria({
      property: "sc-domain:example.com",
      startDate: "2026-09-01",
      endDate: "2026-09-28",
      dimensions: ["page", "query"],
      rowLimit: 100,
    })
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.value.dimensions).toEqual(["page", "query"])
      expect(r.value.rowLimit).toBe(100)
    }
  })

  test("rejects bad dates, >3 dimensions and unknown dimensions", () => {
    expect(validateCriteria({ property: "p", startDate: "nope", endDate: "2026-09-28", dimensions: ["query"] }).ok).toBe(false)
    expect(
      validateCriteria({
        property: "p",
        startDate: "2026-09-01",
        endDate: "2026-09-28",
        dimensions: ["page", "query", "date", "device"],
      }).ok
    ).toBe(false)
    expect(
      validateCriteria({ property: "p", startDate: "2026-09-01", endDate: "2026-09-28", dimensions: ["nope"] }).ok
    ).toBe(false)
  })

  test("clamps rowLimit into the API range", () => {
    const r = validateCriteria({ property: "p", startDate: "2026-09-01", endDate: "2026-09-28", dimensions: ["query"], rowLimit: 99999 })
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.value.rowLimit).toBe(1000)
  })
})
