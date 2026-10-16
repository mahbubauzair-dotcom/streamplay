import { describe, expect, test } from "bun:test"
import {
  computeSiteScore,
  pageSeoCounts,
  pageSeoScore,
  pageSeoStatus,
  SCORE_WEIGHTS,
  type ScoredIssue,
} from "../src/lib/seo/score"

/**
 * Deterministic SEO score model (spec Part 2):
 *   page = max(0, 100 − 20·high − 5·medium − 2·low)
 *   site = round(mean(page score of ELIGIBLE pages))
 */

const issues = (url: string, sev: ("high" | "medium" | "low")[]): ScoredIssue[] =>
  sev.map((s) => ({ severity: s, url }))

describe("pageSeoCounts", () => {
  test("counts each severity", () => {
    expect(pageSeoCounts(issues("/a", ["high", "high", "medium", "low", "low", "low"]))).toEqual({
      high: 2,
      medium: 1,
      low: 3,
    })
  })
  test("empty issues → all zero", () => {
    expect(pageSeoCounts([])).toEqual({ high: 0, medium: 0, low: 0 })
  })
})

describe("pageSeoStatus", () => {
  test("any high → error", () => {
    expect(pageSeoStatus({ high: 1, medium: 0, low: 0 })).toBe("error")
  })
  test("medium without high → warning", () => {
    expect(pageSeoStatus({ high: 0, medium: 2, low: 5 })).toBe("warning")
  })
  test("low-only or clean → pass", () => {
    expect(pageSeoStatus({ high: 0, medium: 0, low: 3 })).toBe("pass")
    expect(pageSeoStatus({ high: 0, medium: 0, low: 0 })).toBe("pass")
  })
})

describe("pageSeoScore", () => {
  test("clean page = 100", () => {
    expect(pageSeoScore({ high: 0, medium: 0, low: 0 })).toBe(100)
  })
  test("weights: 20 / 5 / 2", () => {
    expect(pageSeoScore({ high: 1, medium: 0, low: 0 })).toBe(80)
    expect(pageSeoScore({ high: 0, medium: 1, low: 0 })).toBe(95)
    expect(pageSeoScore({ high: 0, medium: 0, low: 1 })).toBe(98)
    expect(SCORE_WEIGHTS).toEqual({ high: 20, medium: 5, low: 2 })
  })
  test("floor at 0 — never negative", () => {
    expect(pageSeoScore({ high: 6, medium: 0, low: 0 })).toBe(0)
    expect(pageSeoScore({ high: 100, medium: 100, low: 100 })).toBe(0)
  })
})

describe("computeSiteScore", () => {
  const page = (url: string, status = 200, completed = true) => ({
    url,
    status,
    checksCompleted: completed,
    indexable: true,
  })

  test("mean over eligible pages", () => {
    const r = computeSiteScore(
      [page("https://x/"), page("https://x/a"), page("https://x/b")],
      [...issues("https://x/a", ["high"]), ...issues("https://x/b", ["medium", "medium", "low"])]
    )
    // 100, 80, 88 → mean 89.33 → 89
    expect(r.score).toBe(89)
    expect(r.eligiblePages).toBe(3)
    expect(r.pass).toBe(1)
    expect(r.warning).toBe(1)
    expect(r.error).toBe(1)
    expect(r.excludedPages).toBe(0)
  })

  test("non-200 pages are excluded, never averaged in", () => {
    const r = computeSiteScore(
      [page("https://x/"), page("https://x/dead", 500)],
      issues("https://x/dead", ["high"])
    )
    expect(r.eligiblePages).toBe(1)
    expect(r.excludedPages).toBe(1)
    expect(r.score).toBe(100) // only the eligible page counts
    expect(r.excluded[0].reason).toContain("500")
    // excluded pages are still reported as error status
    expect(r.pages.find((p) => p.url === "https://x/dead")?.status).toBe("error")
  })

  test("robots-disallowed pages (status -1) are excluded with a reason", () => {
    const r = computeSiteScore([page("https://x/private", -1)], [])
    expect(r.excluded[0].reason).toContain("robots-disallowed or queued")
    expect(r.score).toBeNull() // no eligible pages at all
  })

  test("issues for unknown URLs do not affect page scores", () => {
    const r = computeSiteScore([page("https://x/")], issues("https://x/ghost", ["high", "medium"]))
    expect(r.pages[0].score).toBe(100)
    expect(r.pages[0].counts.high).toBe(0)
  })

  test("no pages → null score, honest empty state", () => {
    const r = computeSiteScore([], [])
    expect(r.score).toBeNull()
    expect(r.auditedPages).toBe(0)
  })

  test("rounding uses standard rounding", () => {
    // 100 and 88 (100−5−5−2) → mean 94
    const r = computeSiteScore(
      [page("https://x/"), page("https://x/b")],
      issues("https://x/b", ["medium", "medium", "low"])
    )
    expect(r.score).toBe(94)
  })
})
