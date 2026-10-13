import { NextRequest, NextResponse } from "next/server"
import { runCrawl } from "@/lib/seo/crawler"
import { insertScan, insertIssues, insertPages, seoStoreAvailable, type SeoIssueRow, type SeoPageRow } from "@/lib/seo/store"
import { adminTokenOk, adminUnauthorized, selfOrigin } from "@/lib/admin-auth"
import { checkSameOriginUrl } from "@/lib/seo/ssrf"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60 // literal required by Next segment config; Hobby cap

/**
 * POST /api/admin/seo/scan — run one bounded self-origin SEO crawl and
 * persist it as a new scan. Admin token required. The crawl target is always
 * this deployment's own origin (SSRF-safe by construction).
 */

const lastScanAt = new Map<string, number>()
const MIN_SCAN_INTERVAL_MS = 60_000 // rate limit: one scan per origin per minute

export async function POST(req: NextRequest) {
  if (!adminTokenOk(req)) return adminUnauthorized()

  const origin = selfOrigin(req)
  if (!origin) return NextResponse.json({ error: "could not resolve scan origin" }, { status: 400 })
  const check = checkSameOriginUrl(`${origin}/`, origin)
  if (!check.ok) return NextResponse.json({ error: `origin rejected: ${check.reason}` }, { status: 400 })

  const last = lastScanAt.get(origin) ?? 0
  if (Date.now() - last < MIN_SCAN_INTERVAL_MS) {
    const wait = Math.ceil((MIN_SCAN_INTERVAL_MS - (Date.now() - last)) / 1000)
    return NextResponse.json({ error: `rate limited — wait ${wait}s before scanning again` }, { status: 429 })
  }
  lastScanAt.set(origin, Date.now())

  try {
    const result = await runCrawl(origin)

    const scanId = crypto.randomUUID()
    const durationMs = new Date(result.finishedAt).getTime() - new Date(result.startedAt).getTime()

    const issueRows: SeoIssueRow[] = result.issues.map((i, idx) => ({
      id: idx,
      scan_id: scanId,
      severity: i.severity,
      category: i.category,
      check: i.check,
      url: i.url,
      detail: i.detail,
      fix: i.fix,
    }))
    const pageRows: SeoPageRow[] = result.pages.map((p) => ({
      scan_id: scanId,
      url: p.url,
      status: p.status,
      ok: p.ok,
      load_ms: p.loadMs,
      title: p.title,
      title_len: p.titleLen,
      description: p.description,
      description_len: p.descriptionLen,
      h1_count: p.h1Count,
      canonical: p.canonical,
      canonical_self: p.canonicalSelf,
      meta_robots: p.metaRobots,
      indexable: p.indexable,
      lang: p.lang,
      viewport: p.viewport,
      og_tags: p.ogTags,
      favicon: p.favicon,
      links_found: p.linksFound,
      internal_links: p.internalLinks,
      notes: p.notes,
    }))

    let persisted = false
    if (seoStoreAvailable()) {
      persisted = await insertScan({
        id: scanId,
        origin,
        started_at: result.startedAt,
        finished_at: result.finishedAt,
        status: "complete",
        duration_ms: durationMs,
        pages_crawled: result.pages.length,
        truncated: result.truncated,
        counts: result.counts,
        robots_found: result.robots.found,
        sitemap_found: result.sitemap.found,
      })
      if (persisted) {
        await insertIssues(scanId, issueRows)
        await insertPages(scanId, pageRows)
      }
    }

    return NextResponse.json({
      scanId: persisted ? scanId : null,
      persisted,
      persistenceHint: persisted ? null : "Supabase env not configured or schema-seo.sql not applied — scan ran but was not saved",
      origin,
      result,
    })
  } catch (e) {
    return NextResponse.json(
      { error: `scan failed: ${e instanceof Error ? e.message : "unknown error"}` },
      { status: 500 }
    )
  }
}
