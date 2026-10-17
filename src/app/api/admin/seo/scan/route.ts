import { NextRequest, NextResponse } from "next/server"
import { runCrawl, crawlBatch, duplicateIssuesFor, ALL_CHECK_GROUPS, type CheckGroup } from "@/lib/seo/crawler"
import {
  insertScan,
  updateScan,
  insertIssues,
  insertPages,
  getPages,
  seoStoreAvailable,
  type SeoIssueRow,
  type SeoPageRow,
} from "@/lib/seo/store"
import { verifyAdmin, adminAuthzError, selfOrigin } from "@/lib/admin-auth"
import { checkSameOriginUrl } from "@/lib/seo/ssrf"
import { buildRegistry } from "@/lib/seo/registry"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60 // literal required by Next segment config; Hobby cap

/**
 * POST /api/admin/seo/scan — run one bounded self-origin SEO audit.
 * Admin token required. The crawl target is always this deployment's own
 * origin (SSRF-safe by construction).
 *
 * Modes:
 *  - { } or {scope:"quick"}          → legacy one-shot discovery crawl
 *                                      (homepage + links + sitemap), ~25 pages.
 *  - {scope:"inventory", pageType?,  → resumable batch audit over the
 *    sessionId?, offset?, maxPages?,   REGISTRY's eligible URLs (optionally
 *    checkGroups?}                    filtered by page type). Each call
 *                                     audits up to maxPages URLs within the
 *                                     time budget, persists them, and returns
 *                                     {nextOffset, done}; the UI keeps calling
 *                                     until done. Duplicate title/description
 *                                     issues are computed at finalize over
 *                                     the whole stored scan.
 *  - {scope:"urls", urls:[…], …}     → same batch machine over an explicit
 *                                     same-origin URL list.
 */

const lastScanAt = new Map<string, number>()
const MIN_SCAN_INTERVAL_MS = 60_000 // rate limit: one NEW scan per origin per minute

interface ScanBody {
  scope?: "quick" | "inventory" | "urls"
  pageType?: string
  sessionId?: string
  offset?: number
  maxPages?: number
  checkGroups?: string[]
  urls?: string[]
}

export async function POST(req: NextRequest) {
  const authz = await verifyAdmin(req)
  if (!authz.ok) return adminAuthzError(authz)

  const origin = selfOrigin(req)
  if (!origin) return NextResponse.json({ error: "could not resolve scan origin" }, { status: 400 })
  const check = checkSameOriginUrl(`${origin}/`, origin)
  if (!check.ok) return NextResponse.json({ error: `origin rejected: ${check.reason}` }, { status: 400 })

  let body: ScanBody = {}
  try {
    body = (await req.json()) as ScanBody
  } catch {
    /* empty body = quick scan */
  }
  const scope = body.scope === "inventory" || body.scope === "urls" ? body.scope : "quick"

  if (scope === "quick") return quickScan(origin)
  return batchScan(origin, body)
}

// ------------------------------------------------------------------
// quick scan (legacy one-shot behavior, unchanged semantics)
// ------------------------------------------------------------------
async function quickScan(origin: string) {
  const last = lastScanAt.get(origin) ?? 0
  if (Date.now() - last < MIN_SCAN_INTERVAL_MS) {
    const wait = Math.ceil((MIN_SCAN_INTERVAL_MS - (Date.now() - last)) / 1000)
    return NextResponse.json({ error: `rate limited — wait ${wait}s before scanning again` }, { status: 429 })
  }
  lastScanAt.set(origin, Date.now())

  try {
    const result = await runCrawl(origin)
    const registryEligible = buildRegistry().all.filter((e) => e.indexable).length
    return await persistAndRespond(origin, {
      pages: result.pages,
      issues: result.issues,
      startedAt: result.startedAt,
      finishedAt: result.finishedAt,
      truncated: result.truncated,
      robotsFound: result.robots.found,
      sitemapFound: result.sitemap.found,
      robotsInfo: {
        sitemapDirectives: result.robots.sitemapDirectives,
        blocksEverything: result.robots.blocksEverything,
        httpStatus: result.robots.httpStatus,
        fetchMs: result.robots.fetchMs,
        sha256: result.robots.sha256,
      },
      sitemapInfo: {
        urlCount: result.sitemap.urlCount,
        httpStatus: result.sitemap.httpStatus,
        contentType: result.sitemap.contentType,
        bytes: result.sitemap.bytes,
        fetchMs: result.sitemap.fetchMs,
        lastmodSample: result.sitemap.lastmodSample,
      },
      resources: result.resources,
      scope: "quick",
      registryEligible,
    })
  } catch (e) {
    return NextResponse.json(
      { error: `scan failed: ${e instanceof Error ? e.message : "unknown error"}` },
      { status: 500 }
    )
  }
}

// ------------------------------------------------------------------
// batch scan (inventory / explicit urls) — resumable
// ------------------------------------------------------------------
async function batchScan(origin: string, body: ScanBody) {
  const reg = buildRegistry()
  const storeOk = seoStoreAvailable()

  // resolve the URL list for this scope
  let allUrls: string[] = []
  if (body.scope === "urls") {
    const wanted = (body.urls ?? []).filter((u) => typeof u === "string")
    if (wanted.length === 0) return NextResponse.json({ error: "urls required for scope=urls" }, { status: 400 })
    if (wanted.length > 500) return NextResponse.json({ error: "maximum 500 urls per scan session" }, { status: 400 })
    for (const u of wanted) {
      const c = checkSameOriginUrl(u, origin)
      if (!c.ok) return NextResponse.json({ error: `url rejected (${u}): ${c.reason}` }, { status: 400 })
    }
    allUrls = [...new Set(wanted)]
  } else {
    const pageType = body.pageType
    const validTypes = ["landing", "movie", "series", "channel", "category"]
    if (pageType && !validTypes.includes(pageType)) {
      return NextResponse.json({ error: `pageType must be one of ${validTypes.join("|")}` }, { status: 400 })
    }
    allUrls = reg.all
      .filter((e) => e.indexable && (!pageType || e.kind === pageType))
      .map((e) => e.canonical)
    if (allUrls.length === 0) {
      return NextResponse.json({ error: "no eligible urls for this scope/pageType" }, { status: 400 })
    }
  }

  // session: reuse (resume) or create (rate-limited)
  const isResume = Boolean(body.sessionId)
  if (!isResume) {
    const last = lastScanAt.get(origin) ?? 0
    if (Date.now() - last < MIN_SCAN_INTERVAL_MS) {
      const wait = Math.ceil((MIN_SCAN_INTERVAL_MS - (Date.now() - last)) / 1000)
      return NextResponse.json({ error: `rate limited — wait ${wait}s before starting a new scan` }, { status: 429 })
    }
  }
  lastScanAt.set(origin, Date.now())

  const sessionId = isResume ? (body.sessionId as string) : crypto.randomUUID()
  const offset = Math.max(0, Number(body.offset ?? 0) || 0)
  if (offset > allUrls.length) return NextResponse.json({ error: "offset beyond scope" }, { status: 400 })

  const checkGroups = (body.checkGroups ?? []).filter((g): g is CheckGroup =>
    (ALL_CHECK_GROUPS as string[]).includes(g)
  )
  const maxPages = Math.min(50, Math.max(1, Number(body.maxPages ?? 20) || 20))

  // create the scan row on first call — counts carry the scope marker so
  // the UI can compare ONLY same-scope scans (spec Part 11)
  const scopeKey = body.scope === "urls" ? "urls" : `inventory:${body.pageType ?? "all"}`
  let persisted = false
  if (storeOk && !isResume) {
    persisted = await insertScan({
      id: sessionId,
      origin,
      started_at: new Date().toISOString(),
      finished_at: new Date().toISOString(),
      status: "partial",
      duration_ms: 0,
      pages_crawled: 0,
      truncated: false,
      counts: { high: 0, medium: 0, low: 0, scope: scopeKey },
      robots_found: true,
      sitemap_found: true,
    })
  }

  const batch = await crawlBatch(allUrls.slice(offset, offset + maxPages), origin, { checkGroups })
  const nextOffset = offset + maxPages
  const done = nextOffset >= allUrls.length || (!batch.truncated && nextOffset >= allUrls.length)
  const actuallyDone = batch.truncated ? nextOffset >= allUrls.length : done

  // persist this batch
  let storedPages = 0
  if (storeOk) {
    const pageRows: SeoPageRow[] = batch.pages.map((p) => ({
      scan_id: sessionId,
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
      x_robots_tag: p.xRobotsTag,
      indexable: p.indexable,
      lang: p.lang,
      viewport: p.viewport,
      og_tags: p.ogTags,
      twitter_tags: p.twitterTags,
      favicon: p.favicon,
      links_found: p.linksFound,
      internal_links: p.internalLinks,
      notes: p.notes,
    }))
    persisted = (await insertPages(sessionId, pageRows)) && (persisted || !isResume)
    storedPages = pageRows.length

    const issueRows: SeoIssueRow[] = batch.issues.map((i, idx) => ({
      id: offset + idx,
      scan_id: sessionId,
      severity: i.severity,
      category: i.category,
      check: i.check,
      url: i.url,
      detail: i.detail,
      fix: i.fix,
    }))
    if (issueRows.length > 0) await insertIssues(sessionId, issueRows)
  }

  // finalize: duplicate detection + scan row completion
  let duplicates: SeoIssueRow[] = []
  if (actuallyDone && storeOk) {
    const stored = await getPages(sessionId)
    if (stored.length > 0) {
      const dupIssues = duplicateIssuesFor(
        stored.map((p) => ({
          url: p.url,
          status: p.status,
          ok: p.ok,
          loadMs: p.load_ms,
          title: p.title,
          titleLen: p.title_len,
          description: p.description,
          descriptionLen: p.description_len,
          h1Count: p.h1_count,
          canonical: p.canonical,
          canonicalSelf: p.canonical_self,
          metaRobots: p.meta_robots,
          xRobotsTag: p.x_robots_tag ?? "",
          indexable: p.indexable,
          lang: p.lang,
          viewport: p.viewport,
          ogTags: p.og_tags,
          twitterTags: p.twitter_tags ?? 0,
          favicon: p.favicon,
          linksFound: p.links_found,
          internalLinks: p.internal_links,
          imgTotal: 0,
          imgMissingAlt: 0,
          jsonldBlocks: 0,
          jsonldInvalid: 0,
          notes: p.notes ?? [],
        }))
      )
      duplicates = dupIssues.map((i, idx) => ({
        id: 1_000_000 + idx,
        scan_id: sessionId,
        severity: i.severity,
        category: i.category,
        check: i.check,
        url: i.url,
        detail: i.detail,
        fix: i.fix,
      }))
      if (duplicates.length > 0) await insertIssues(sessionId, duplicates)
    }
    await updateScan(sessionId, {
      status: "complete",
      finished_at: new Date().toISOString(),
      pages_crawled: stored.length || nextOffset,
      truncated: batch.truncated,
      counts: {
        high: batch.issues.filter((i) => i.severity === "high").length,
        medium: batch.issues.filter((i) => i.severity === "medium").length,
        low: batch.issues.filter((i) => i.severity === "low").length,
        scope: scopeKey,
      },
    })
  }

  return NextResponse.json({
    scope: body.scope ?? "inventory",
    sessionId,
    persisted: storeOk ? persisted : false,
    persistenceHint: storeOk
      ? null
      : "Supabase env not configured or schema-seo.sql not applied — batches ran but were not saved; history/duplicates disabled.",
    totalUrls: allUrls.length,
    offset,
    nextOffset,
    done: actuallyDone,
    truncated: batch.truncated,
    elapsedMs: batch.elapsedMs,
    pages: batch.pages,
    issues: batch.issues,
    duplicateIssues: actuallyDone ? duplicates : null,
    counts: {
      high: batch.issues.filter((i) => i.severity === "high").length,
      medium: batch.issues.filter((i) => i.severity === "medium").length,
      low: batch.issues.filter((i) => i.severity === "low").length,
    },
  })
}

// shared response shape for the quick path
async function persistAndRespond(
  _origin: string,
  ctx: {
    pages: PageLike[]
    issues: { severity: string; category: string; check: string; url: string; detail: string; fix: string }[]
    startedAt: string
    finishedAt: string
    truncated: boolean
    robotsFound: boolean
    sitemapFound: boolean
    robotsInfo: { sitemapDirectives: string[]; blocksEverything: boolean; httpStatus: number; fetchMs: number; sha256: string }
    sitemapInfo: { urlCount: number; httpStatus: number; contentType: string; bytes: number; fetchMs: number; lastmodSample: string[] }
    resources: { url: string; status: number; ok: boolean; note: string }[]
    scope: string
    registryEligible: number
  }
) {
  const scanId = crypto.randomUUID()
  const durationMs = new Date(ctx.finishedAt).getTime() - new Date(ctx.startedAt).getTime()
  const counts = {
    high: ctx.issues.filter((i) => i.severity === "high").length,
    medium: ctx.issues.filter((i) => i.severity === "medium").length,
    low: ctx.issues.filter((i) => i.severity === "low").length,
  }

  let persisted = false
  if (seoStoreAvailable()) {
    persisted = await insertScan({
      id: scanId,
      origin: _origin,
      started_at: ctx.startedAt,
      finished_at: ctx.finishedAt,
      status: "complete",
      duration_ms: durationMs,
      pages_crawled: ctx.pages.length,
      truncated: ctx.truncated,
      counts: { ...counts, scope: ctx.scope },
      robots_found: ctx.robotsFound,
      sitemap_found: ctx.sitemapFound,
    })
    if (persisted) {
      await insertIssues(
        scanId,
        ctx.issues.map((i, idx) => ({ ...i, id: idx, scan_id: scanId }))
      )
      await insertPages(scanId, toPageRows(ctx.pages, scanId))
    }
  }
  return NextResponse.json({
    scanId: persisted ? scanId : null,
    persisted,
    persistenceHint: persisted ? null : "Supabase env not configured or schema-seo.sql not applied — scan ran but was not saved",
    origin: _origin,
    scope: "quick",
    done: true,
    registryEligible: ctx.registryEligible,
    result: {
      pages: ctx.pages,
      issues: ctx.issues,
      counts,
      truncated: ctx.truncated,
      startedAt: ctx.startedAt,
      finishedAt: ctx.finishedAt,
      robots: {
        found: ctx.robotsFound,
        sitemapDirectives: ctx.robotsInfo.sitemapDirectives,
        blocksEverything: ctx.robotsInfo.blocksEverything,
        httpStatus: ctx.robotsInfo.httpStatus,
        fetchMs: ctx.robotsInfo.fetchMs,
        sha256: ctx.robotsInfo.sha256,
      },
      sitemap: {
        found: ctx.sitemapFound,
        urlCount: ctx.sitemapInfo.urlCount,
        httpStatus: ctx.sitemapInfo.httpStatus,
        contentType: ctx.sitemapInfo.contentType,
        bytes: ctx.sitemapInfo.bytes,
        fetchMs: ctx.sitemapInfo.fetchMs,
        lastmodSample: ctx.sitemapInfo.lastmodSample,
      },
      resources: ctx.resources,
    },
  })
}

type PageLike = {
  url: string
  status: number
  ok: boolean
  loadMs: number
  title: string
  titleLen: number
  description: string
  descriptionLen: number
  h1Count: number
  canonical: string
  canonicalSelf: boolean
  metaRobots: string
  indexable: boolean
  lang: string
  viewport: boolean
  ogTags: number
  favicon: boolean
  linksFound: number
  internalLinks: number
  imgTotal?: number
  imgMissingAlt?: number
  jsonldBlocks?: number
  jsonldInvalid?: number
  notes: string[]
}

function toPageRows(pages: PageLike[], scanId: string): SeoPageRow[] {
  return pages.map((p) => ({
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
}
