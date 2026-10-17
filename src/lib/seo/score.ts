/**
 * Deterministic internal SEO score (spec Part 2 — "Real SEO score").
 *
 * THIS IS NOT A GOOGLE RANKING SCORE. It is an internal, fully documented
 * health metric computed ONLY from completed checks on actual crawled
 * responses of the site's own origin. No hardcoded values, no sample data.
 *
 * Final documented model (per eligible page):
 *
 *   page score = max(0, 100 − 20·high − 5·medium − 2·low)
 *
 *   where high/medium/low are the counts of audit issues at each severity
 *   found on that page's server-rendered response (crawl/metadata/content/
 *   social/structure checks). Weight rationale:
 *
 *     high   = -20  critical/blocking (unreachable, noindex on an indexable
 *                     page, missing title/canonical, robots blocks crawlers…)
 *     medium =  -5  warning (length guidance, missing description, duplicate
 *                     copies, missing OG subset…)
 *     low    =  -2  advisory (missing lang, favicon, viewport…)
 *
 *   A page can never go below 0. A missing OPTIONAL field (og image, favicon)
 *   is advisory at most — never critical.
 *
 *   site score = round(mean(page score of ELIGIBLE pages))
 *
 *   Eligible pages = crawled pages whose checks actually COMPLETED (HTTP 200
 *   and parseable HTML). Pages excluded from scoring (non-200, non-HTML,
 *   robots-disallowed) are listed in `excluded` — they are reported, never
 *   silently averaged in or out.
 *
 *   Per-page status:  error = any high issue · warning = any medium issue ·
 *                     pass  = no issues (or low-only advisories)
 */

import type { Severity } from "./crawler"

export const SCORE_WEIGHTS: Record<Severity, number> = { high: 20, medium: 5, low: 2 }
export const SCORE_FLOOR = 0
export const SCORE_START = 100

export const SCORE_FORMULA =
  `page = max(0, ${SCORE_START} − ${SCORE_WEIGHTS.high}·high − ${SCORE_WEIGHTS.medium}·medium − ${SCORE_WEIGHTS.low}·low); ` +
  `site = round(mean(page score of eligible pages))`

export type PageStatus = "pass" | "warning" | "error"

export interface ScoredIssue {
  severity: Severity
  url: string
}

export interface ScoreInputPage {
  url: string
  status: number
  /** true when the crawl actually fetched and parsed the page (checks completed) */
  checksCompleted: boolean
  indexable: boolean
}

export interface PageScore {
  url: string
  status: PageStatus
  score: number
  counts: Record<Severity, number>
  /** page was crawled but excluded from the site score (checks did not complete) */
  excluded: boolean
  excludedReason?: string
}

export interface SiteScore {
  /** 0–100, rounded mean over eligible pages; null when no eligible pages */
  score: number | null
  formula: string
  computedAt: string
  auditedPages: number
  eligiblePages: number
  excludedPages: number
  pass: number
  warning: number
  error: number
  pages: PageScore[]
  excluded: { url: string; reason: string }[]
}

export function pageSeoCounts(issues: ScoredIssue[]): Record<Severity, number> {
  const counts: Record<Severity, number> = { high: 0, medium: 0, low: 0 }
  for (const i of issues) counts[i.severity] = (counts[i.severity] ?? 0) + 1
  return counts
}

export function pageSeoStatus(counts: Record<Severity, number>): PageStatus {
  if (counts.high > 0) return "error"
  if (counts.medium > 0) return "warning"
  return "pass"
}

export function pageSeoScore(counts: Record<Severity, number>): number {
  const penalty = counts.high * SCORE_WEIGHTS.high + counts.medium * SCORE_WEIGHTS.medium + counts.low * SCORE_WEIGHTS.low
  return Math.max(SCORE_FLOOR, SCORE_START - penalty)
}

/**
 * Score a full audit result. `pages` come from the crawler (quick scan or a
 * completed batch scope); `issuesByPage` maps page URL → issues for that page
 * (issues whose url matches no page are counted at site level only and do not
 * affect page scores).
 */
export function computeSiteScore(
  pages: ScoreInputPage[],
  issues: ScoredIssue[],
  opts?: { computedAt?: string }
): SiteScore {
  const byUrl = new Map<string, ScoredIssue[]>()
  for (const i of issues) {
    const arr = byUrl.get(i.url) ?? []
    arr.push(i)
    byUrl.set(i.url, arr)
  }

  const scored: PageScore[] = []
  const excluded: { url: string; reason: string }[] = []

  for (const p of pages) {
    const counts = pageSeoCounts(byUrl.get(p.url) ?? [])
    if (!p.checksCompleted || p.status !== 200) {
      const reason =
        p.status === -1
          ? "not fetched (robots-disallowed or queued past limit)"
          : p.status !== 200
            ? `HTTP ${p.status} — HTML checks did not run`
            : "checks did not complete (no parseable HTML)"
      scored.push({ url: p.url, status: "error", score: 0, counts, excluded: true, excludedReason: reason })
      excluded.push({ url: p.url, reason })
      continue
    }
    scored.push({ url: p.url, status: pageSeoStatus(counts), score: pageSeoScore(counts), counts, excluded: false })
  }

  const eligible = scored.filter((s) => !s.excluded)
  const score =
    eligible.length > 0 ? Math.round(eligible.reduce((n, s) => n + s.score, 0) / eligible.length) : null

  return {
    score,
    formula: SCORE_FORMULA,
    computedAt: opts?.computedAt ?? new Date().toISOString(),
    auditedPages: pages.length,
    eligiblePages: eligible.length,
    excludedPages: excluded.length,
    pass: eligible.filter((s) => s.status === "pass").length,
    warning: eligible.filter((s) => s.status === "warning").length,
    error: eligible.filter((s) => s.status === "error").length,
    pages: scored,
    excluded,
  }
}
