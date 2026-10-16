/**
 * Featured-wall selection for /webseries/ — English/Latin-script titles
 * first, largest catalogs first. Pins the regression where the previous
 * Z→A sort surfaced CJK/Arabic original titles at the top of the public
 * page (owner report, 2026-10-14).
 *
 * Run: bun test tests/featured-series.test.ts
 */
import { describe, test, expect } from "bun:test"
import {
  featuredSeriesEntries,
  isBasicLatinTitle,
  type RegistryEntry,
} from "../src/lib/seo/registry"

function entry(title: string, eps: number): RegistryEntry {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "x"
  return {
    kind: "series",
    slug,
    url: `/webseries/${slug}/`,
    canonical: `https://stream.playbeatdigital.store/webseries/${slug}/`,
    title,
    description: "test entry",
    h1: title,
    ogImage: null,
    indexable: true,
    sourceFields: [],
    warnings: [],
    seriesId: 1,
    eps,
  }
}

describe("isBasicLatinTitle", () => {
  test("accepts Latin letters, digits and leading punctuation/spaces", () => {
    expect(isBasicLatinTitle("The Simpsons")).toBe(true)
    expect(isBasicLatinTitle("9-1-1")).toBe(true)
    expect(isBasicLatinTitle("  Grey's Anatomy")).toBe(true)
    expect(isBasicLatinTitle("'Allo 'Allo!")).toBe(true)
    expect(isBasicLatinTitle("Pokémon")).toBe(true) // first char decides
  })

  test("rejects CJK, Arabic, Korean and empty titles", () => {
    expect(isBasicLatinTitle("鉄腕アトム")).toBe(false)
    expect(isBasicLatinTitle("يونس ولد فضة")).toBe(false)
    expect(isBasicLatinTitle("도전: 김의 소리")).toBe(false)
    expect(isBasicLatinTitle("")).toBe(false)
    expect(isBasicLatinTitle("   ")).toBe(false)
  })
})

describe("featuredSeriesEntries", () => {
  test("Latin titles only, ordered by episodes desc — CJK/Arabic excluded", () => {
    const items = [
      entry("鉄腕アトム", 100),
      entry("A Small Show", 3),
      entry("The Simpsons", 2485),
      entry("يونس ولد فضة", 60),
      entry("Grey's Anatomy", 2323),
      entry("Pokémon", 1905),
    ]
    const picked = featuredSeriesEntries(items, 48)
    expect(picked.map((e) => e.title)).toEqual([
      "The Simpsons",
      "Grey's Anatomy",
      "Pokémon",
      "A Small Show",
    ])
  })

  test("respects the limit and keeps eps-desc order", () => {
    const items = [entry("B Show", 10), entry("A Show", 20), entry("C Show", 30)]
    expect(featuredSeriesEntries(items, 2).map((e) => e.title)).toEqual(["C Show", "A Show"])
  })

  test("entries without eps are never featured", () => {
    const noEps = entry("No Eps", 5)
    delete (noEps as Partial<RegistryEntry>).eps
    const picked = featuredSeriesEntries([noEps, entry("Has Eps", 1)])
    expect(picked.map((e) => e.title)).toEqual(["Has Eps"])
  })

  test("does not mutate the input array", () => {
    const items = [entry("B Show", 10), entry("A Show", 20)]
    featuredSeriesEntries(items, 48)
    expect(items.map((e) => e.title)).toEqual(["B Show", "A Show"])
  })
})
