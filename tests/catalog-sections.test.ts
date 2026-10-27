import { describe, expect, test } from "bun:test"
import type { RegistryEntry } from "../src/lib/seo/registry"
import {
  entryYear,
  newReleaseEntries,
  trendingMovieEntries,
  trendingSeriesEntries,
  yearEntries,
} from "../src/lib/seo/registry"

// ---------- factories (synthetic entries — no catalog dependency) ----------

const MAX_YEAR = new Date().getUTCFullYear() + 1

let seq = 0
function entry(partial: Partial<RegistryEntry> & { h1: string }): RegistryEntry {
  seq += 1
  return {
    kind: "movie",
    slug: `slug-${seq}`,
    url: `/movies/slug-${seq}/`,
    canonical: `https://x.test/movies/slug-${seq}/`,
    title: `${partial.h1} | StreamPlay`,
    description: "synthetic",
    ogImage: null,
    indexable: true,
    sourceFields: [],
    warnings: [],
    ...partial,
  } as RegistryEntry
}

const movie = (name: string, year: number | null, id: number) =>
  entry({ kind: "movie", h1: year ? `${name} (${year})` : name, movieId: id })
const show = (name: string, year: number | null, eps: number, id = seq + 1) =>
  entry({ kind: "series", h1: year ? `${name} (${year})` : name, eps, seriesId: id })

// ---------- entryYear ----------

describe("entryYear", () => {
  test("parses trailing (YYYY) from the h1", () => {
    expect(entryYear(movie("Alpha", 2024, 1))).toBe(2024)
    expect(entryYear(movie("Alpha", null, 1))).toBeNull()
    expect(entryYear(movie("2026", null, 1))).toBeNull() // bare year, not in parens
  })

  test("rejects implausible years (junk catalog years like 2086)", () => {
    expect(entryYear(movie("Junk", MAX_YEAR + 50, 1))).toBeNull()
    expect(entryYear(movie("Old", 1899, 1))).toBeNull()
  })
})

// ---------- newReleaseEntries ----------

describe("newReleaseEntries", () => {
  test("newest year first, deterministic title tiebreak, yearless excluded", () => {
    const entries = [
      movie("Zebra", 2024, 1),
      movie("Beta", 2026, 2),
      movie("NoYear", null, 3),
      movie("Alpha", 2026, 4),
      movie("Old", 1999, 5),
    ]
    const out = newReleaseEntries(entries, 10)
    expect(out.map((e) => e.h1)).toEqual([
      "Alpha (2026)",
      "Beta (2026)",
      "Zebra (2024)",
      "Old (1999)",
    ])
  })

  test("respects the limit", () => {
    const entries = [2026, 2025, 2024, 2023, 2022].map((y, i) => movie(`M${i}`, y, i))
    expect(newReleaseEntries(entries, 3)).toHaveLength(3)
    expect(newReleaseEntries(entries, 3)[0].h1).toBe("M0 (2026)")
  })
})

// ---------- yearEntries ----------

describe("yearEntries", () => {
  test("exact-year wall, alphabetical, other years excluded", () => {
    const entries = [
      movie("Zulu", 2026, 1),
      movie("Alpha", 2026, 2),
      movie("Beta", 2025, 3),
    ]
    const out = yearEntries(entries, 2026, 10)
    expect(out.map((e) => e.h1)).toEqual(["Alpha (2026)", "Zulu (2026)"])
    expect(yearEntries(entries, 2027, 10)).toEqual([])
  })
})

// ---------- trendingSeriesEntries ----------

describe("trendingSeriesEntries", () => {
  test("biggest episode libraries first, Latin-script only", () => {
    const entries = [
      show("Small", 2024, 5),
      show("Huge", 2023, 1188),
      show("Mid", 2025, 310),
      show("日本語ショー", 2024, 900), // non-Latin — public-wall norm excludes
    ]
    const out = trendingSeriesEntries(entries, 10)
    expect(out.map((e) => e.h1)).toEqual(["Huge (2023)", "Mid (2025)", "Small (2024)"])
  })

  test("zero-episode entries are excluded", () => {
    const entries = [show("Empty", 2026, 0)]
    expect(trendingSeriesEntries(entries, 10)).toEqual([])
  })
})

// ---------- trendingMovieEntries ----------

describe("trendingMovieEntries", () => {
  test("freshest provider additions first (highest stream id)", () => {
    const entries = [movie("Early", 2020, 101), movie("Late", 2024, 909), movie("Mid", 2022, 500)]
    const out = trendingMovieEntries(entries, 2)
    expect(out.map((e) => e.movieId)).toEqual([909, 500])
  })
})
