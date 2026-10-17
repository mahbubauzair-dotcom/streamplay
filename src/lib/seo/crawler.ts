/**
 * SEO self-audit crawler.
 *
 * Crawls the site's own origin only (see ssrf.ts): robots.txt, sitemap.xml,
 * the homepage, same-origin HTML pages discovered from <a href> links, and a
 * list of core static resources. For every HTML page it extracts title,
 * meta description, meta robots, canonical, H1 count, lang, viewport, Open
 * Graph tags and favicon, then produces severity-ranked issues with concrete
 * fix suggestions. Duplicate titles/descriptions across pages are detected.
 *
 * Bounded by design: MAX_PAGES pages, FETCH_TIMEOUT_MS per fetch, CONCURRENCY
 * parallel fetches, and an overall wall-clock budget — a scan always fits in
 * a single Vercel Hobby function invocation (60 s cap).
 */

import { createHash } from "crypto"
import { parseRobotsTxt, NO_ROBOTS, type RobotsRules } from "./robots"
import { safeFetch } from "./ssrf"

export const MAX_PAGES = 25
export const FETCH_TIMEOUT_MS = 8000
export const CONCURRENCY = 5
export const BUDGET_MS = 45_000

export type Severity = "high" | "medium" | "low"

export interface SeoIssue {
  severity: Severity
  category: "crawl" | "metadata" | "content" | "social" | "structure"
  check: string
  url: string
  detail: string
  fix: string
}

export interface PageAudit {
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
  /** X-Robots-Tag HTTP response header ("" = not set). Checked alongside meta robots. */
  xRobotsTag: string
  indexable: boolean
  lang: string
  viewport: boolean
  ogTags: number
  twitterTags: number
  favicon: boolean
  linksFound: number
  internalLinks: number
  imgTotal: number
  imgMissingAlt: number
  jsonldBlocks: number
  jsonldInvalid: number
  notes: string[]
}

export interface CrawlResult {
  origin: string
  startedAt: string
  finishedAt: string
  truncated: boolean
  pages: PageAudit[]
  issues: SeoIssue[]
  robots: {
    found: boolean
    sitemapDirectives: string[]
    blocksEverything: boolean
    size: number
    httpStatus: number
    fetchMs: number
    sha256: string
  }
  sitemap: {
    found: boolean
    urlCount: number
    crossOriginUrls: number
    error?: string
    httpStatus: number
    contentType: string
    bytes: number
    fetchMs: number
    lastmodSample: string[]
  }
  resources: { url: string; status: number; ok: boolean; note: string }[]
  counts: Record<Severity, number>
}

interface ParsedPage {
  title: string
  description: string
  metaRobots: string
  canonical: string
  h1Count: number
  lang: string
  viewport: boolean
  ogTags: number
  twitterTags: number
  favicon: boolean
  imgTotal: number
  imgMissingAlt: number
  jsonldBlocks: number
  jsonldInvalid: number
  links: { href: string; isSameOrigin: boolean; isHash: boolean }[]
}

/** Count <img> elements and how many lack an alt attribute (objectively measurable). */
export function countImages(html: string): { total: number; missingAlt: number } {
  const imgs = html.match(/<img\b[^>]*>/gi) ?? []
  let missingAlt = 0
  for (const tag of imgs) {
    const m = tag.match(/\balt=["']([^"']*)["']/i)
    if (!m || m[1].trim() === "") missingAlt++
  }
  return { total: imgs.length, missingAlt }
}

/** Count JSON-LD blocks and how many fail JSON.parse (syntax check only). */
export function countJsonLd(html: string): { blocks: number; invalid: number } {
  const blocks = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)]
  let invalid = 0
  for (const b of blocks) {
    try {
      JSON.parse(b[1].trim())
    } catch {
      invalid++
    }
  }
  return { blocks: blocks.length, invalid }
}

// ---------- HTML parsing (tag-scoped regex; inputs are our own pages) ----------

function metaContent(html: string, name: string): string {
  const patterns = [
    new RegExp(`<meta[^>]+name=["']${name}["'][^>]*content=["']([^"']*)["']`, "i"),
    new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*name=["']${name}["']`, "i"),
    new RegExp(`<meta[^>]+property=["']${name}["'][^>]*content=["']([^"']*)["']`, "i"),
    new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*property=["']${name}["']`, "i"),
  ]
  for (const re of patterns) {
    const m = html.match(re)
    if (m) return decodeEntities(m[1].trim())
  }
  return ""
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
}

export function parseHtml(html: string, baseUrl: string): ParsedPage {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
  const title = titleMatch ? decodeEntities(titleMatch[1].replace(/\s+/g, " ").trim()) : ""

  const canonicalMatch = html.match(/<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']*)["']/i) ||
    html.match(/<link[^>]+href=["']([^"']*)["'][^>]*rel=["']canonical["']/i)
  let canonical = canonicalMatch ? canonicalMatch[1].trim() : ""
  if (canonical) {
    try {
      canonical = new URL(canonical, baseUrl).toString()
    } catch {
      /* keep raw */
    }
  }

  const h1Count = (html.match(/<h1[\s>]/gi) ?? []).length

  const links: ParsedPage["links"] = []
  const linkRe = /<a\b[^>]*href=["']([^"']*)["'][^>]*>/gi
  let m: RegExpExecArray | null
  while ((m = linkRe.exec(html)) !== null) {
    const raw = m[1]
    const isHash = raw === "" || raw.startsWith("#") || raw.toLowerCase().startsWith("javascript:")
    if (!isHash && /^(mailto:|tel:)/i.test(raw)) continue
    let abs = raw
    if (!isHash) {
      try {
        abs = new URL(raw, baseUrl).toString()
      } catch {
        continue
      }
    }
    const isSameOrigin = isHash || new URL(abs).origin === new URL(baseUrl).origin
    links.push({ href: isHash ? baseUrl : abs, isSameOrigin, isHash })
  }

  const ogTags = ["og:title", "og:description", "og:image", "og:url"].filter((p) => metaContent(html, p)).length
  const twitterTags = ["twitter:card", "twitter:title", "twitter:description", "twitter:image"].filter((p) => metaContent(html, p)).length
  const favicon =
    /<link[^>]+rel=["'][^"']*icon[^"']*["']/i.test(html) ||
    /<link[^>]+rel=["']apple-touch-icon["']/i.test(html)
  const lang = (html.match(/<html[^>]+lang=["']([^"']*)["']/i) ?? [])[1] ?? ""
  const viewport = !!metaContent(html, "viewport")
  const imgs = countImages(html)
  const jsonld = countJsonLd(html)

  return {
    title,
    description: metaContent(html, "description"),
    metaRobots: metaContent(html, "robots").toLowerCase(),
    canonical,
    h1Count,
    lang,
    viewport,
    ogTags,
    twitterTags,
    favicon,
    imgTotal: imgs.total,
    imgMissingAlt: imgs.missingAlt,
    jsonldBlocks: jsonld.blocks,
    jsonldInvalid: jsonld.invalid,
    links,
  }
}

// ---------- duplicate detection ----------

export function findDuplicates(
  pages: { url: string; title: string; description: string }[]
): { duplicateTitles: Map<string, string[]>; duplicateDescriptions: Map<string, string[]> } {
  const titles = new Map<string, string[]>()
  const descs = new Map<string, string[]>()
  for (const p of pages) {
    const t = p.title.trim().toLowerCase()
    if (t) titles.set(t, [...(titles.get(t) ?? []), p.url])
    const d = p.description.trim().toLowerCase()
    if (d) descs.set(d, [...(descs.get(d) ?? []), p.url])
  }
  const filterMulti = (m: Map<string, string[]>) => new Map([...m.entries()].filter(([, urls]) => urls.length > 1))
  return { duplicateTitles: filterMulti(titles), duplicateDescriptions: filterMulti(descs) }
}

// ---------- bounded concurrency ----------

async function pooled<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const idx = next++
      results[idx] = await fn(items[idx])
    }
  })
  await Promise.all(workers)
  return results
}

// ---------- the crawl ----------

const CORE_RESOURCES = ["/robots.txt", "/sitemap.xml", "/manifest.webmanifest", "/logo.svg"]

export async function runCrawl(origin: string): Promise<CrawlResult> {
  const startedAt = new Date().toISOString()
  const start = Date.now()
  const issues: SeoIssue[] = []
  const deadline = () => start + BUDGET_MS - Date.now() < 3000 // stop when <3s remain

  // 1) robots.txt (with live fetch evidence)
  const robotsRes = await safeFetch(`${origin}/robots.txt`, origin, { timeoutMs: FETCH_TIMEOUT_MS })
  let robots: RobotsRules = NO_ROBOTS
  let robotsSize = 0
  if (robotsRes.ok && robotsRes.body !== null) {
    robots = parseRobotsTxt(robotsRes.body)
    robotsSize = robotsRes.body.length
  }
  const robotsSha256 = robotsRes.body ? createHash("sha256").update(robotsRes.body).digest("hex") : ""

  // 2) sitemap.xml (with live fetch evidence)
  const sitemapRes = await safeFetch(`${origin}/sitemap.xml`, origin, { timeoutMs: FETCH_TIMEOUT_MS })
  const sitemap = {
    found: false,
    urlCount: 0,
    crossOriginUrls: 0,
    error: undefined as string | undefined,
    httpStatus: sitemapRes.status,
    contentType: sitemapRes.contentType,
    bytes: sitemapRes.body?.length ?? 0,
    fetchMs: sitemapRes.elapsedMs,
    lastmodSample: [] as string[],
  }
  let sitemapUrls: string[] = []
  if (sitemapRes.ok && sitemapRes.body) {
    sitemap.found = true
    sitemapUrls = [...sitemapRes.body.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)].map((m) => m[1])
    sitemap.urlCount = sitemapUrls.length
    sitemap.lastmodSample = [...sitemapRes.body.matchAll(/<lastmod>\s*([^<]+?)\s*<\/lastmod>/gi)]
      .map((m) => m[1])
      .slice(0, 3)
    sitemap.crossOriginUrls = sitemapUrls.filter((u) => {
      try {
        return new URL(u).origin !== origin
      } catch {
        return true
      }
    }).length
  } else {
    sitemap.error = sitemapRes.error ?? `status ${sitemapRes.status}`
  }

  // 3) queue: homepage first, then same-origin links, then sitemap URLs
  const queue: string[] = [`${origin}/`]
  const seen = new Set(queue)

  const homeRes = await safeFetch(queue[0], origin, { timeoutMs: FETCH_TIMEOUT_MS })
  const pages: PageAudit[] = []
  const htmlResults: { url: string; status: number; parsed: ParsedPage | null; loadMs: number; notes: string[] }[] = []

  const auditOne = async (url: string, res: Awaited<ReturnType<typeof safeFetch>>): Promise<void> => {
    const notes: string[] = []
    let parsed: ParsedPage | null = null
    if (res.body) {
      const ct = "text/html" // safeFetch only returns bodies for text-ish types
      if (res.status === 200) parsed = parseHtml(res.body, url)
      else notes.push(`HTTP ${res.status}`)
    } else if (res.status === 200) {
      notes.push("non-HTML response")
    } else {
      notes.push(res.error ?? `HTTP ${res.status}`)
    }
    htmlResults.push({ url, status: res.status, parsed, loadMs: res.elapsedMs, notes })
    pages.push({
      url,
      status: res.status,
      ok: res.ok && !res.crossOriginRedirect,
      loadMs: res.elapsedMs,
      title: parsed?.title ?? "",
      titleLen: parsed?.title.length ?? 0,
      description: parsed?.description ?? "",
      descriptionLen: parsed?.description.length ?? 0,
      h1Count: parsed?.h1Count ?? 0,
      canonical: parsed?.canonical ?? "",
      canonicalSelf: !!parsed?.canonical && parsed.canonical === url,
      metaRobots: parsed?.metaRobots ?? "",
      xRobotsTag: res.xRobotsTag ?? "",
      indexable: !parsed || !/noindex/.test(parsed.metaRobots),
      lang: parsed?.lang ?? "",
      viewport: parsed?.viewport ?? false,
      ogTags: parsed?.ogTags ?? 0,
      twitterTags: parsed?.twitterTags ?? 0,
      favicon: parsed?.favicon ?? false,
      linksFound: parsed?.links.length ?? 0,
      internalLinks: parsed?.links.filter((l) => l.isSameOrigin && !l.isHash).length ?? 0,
      imgTotal: parsed?.imgTotal ?? 0,
      imgMissingAlt: parsed?.imgMissingAlt ?? 0,
      jsonldBlocks: parsed?.jsonldBlocks ?? 0,
      jsonldInvalid: parsed?.jsonldInvalid ?? 0,
      notes,
    })
  }

  if (homeRes.ok || homeRes.status > 0) await auditOne(queue[0], homeRes)
  if (homeRes.body) {
    const parsed = parseHtml(homeRes.body, queue[0])
    for (const l of parsed.links) {
      if (l.isHash || !l.isSameOrigin || seen.has(l.href)) continue
      try {
        const u = new URL(l.href)
        if (u.pathname.startsWith("/api/")) continue // JSON APIs are not SEO pages
        u.hash = ""
        const clean = u.toString()
        if (!seen.has(clean)) {
          seen.add(clean)
          queue.push(clean)
        }
      } catch {
        /* skip malformed */
      }
    }
  }
  for (const u of sitemapUrls) {
    try {
      const clean = new URL(u).toString()
      if (new URL(clean).origin === origin && !seen.has(clean)) {
        seen.add(clean)
        queue.push(clean)
      }
    } catch {
      /* skip malformed */
    }
  }

  // 4) crawl the rest of the queue (bounded, robots-respected, time-budgeted)
  const rest = queue.slice(1, MAX_PAGES)
  let truncated = queue.length - 1 > MAX_PAGES
  await pooled(rest, CONCURRENCY, async (url) => {
    if (deadline()) {
      truncated = true
      return
    }
    const path = new URL(url).pathname + new URL(url).search
    if (robots.found && !robots.isAllowed(path, "StreamPlaySEOBot")) {
      htmlResults.push({ url, status: -1, parsed: null, loadMs: 0, notes: ["disallowed by robots.txt"] })
      return
    }
    const res = await safeFetch(url, origin, { timeoutMs: FETCH_TIMEOUT_MS })
    if (res.body) await auditOne(url, res)
  })

  // 5) core static resources (HEAD-ish: GET but small)
  const resources: CrawlResult["resources"] = []
  await pooled(CORE_RESOURCES.filter((p) => p !== "/robots.txt" && p !== "/sitemap.xml"), CONCURRENCY, async (p) => {
    if (deadline()) return
    const res = await safeFetch(`${origin}${p}`, origin, { timeoutMs: FETCH_TIMEOUT_MS, maxBytes: 10_000 })
    resources.push({ url: `${origin}${p}`, status: res.status, ok: res.ok, note: res.ok ? "ok" : res.error ?? `HTTP ${res.status}` })
  })

  // 6) internal link check (broken-link detection on discovered non-hash same-origin links)
  const internalLinks = [...new Set(htmlResults.flatMap((h) => h.parsed?.links.filter((l) => l.isSameOrigin && !l.isHash).map((l) => l.href) ?? []))].filter(
    (u) => {
      try {
        return !new URL(u).pathname.startsWith("/api/")
      } catch {
        return false
      }
    }
  )
  const linkStatus = new Map<string, number>()
  await pooled(internalLinks.slice(0, 20), 8, async (u) => {
    if (deadline()) return
    const res = await safeFetch(u, origin, { timeoutMs: 6000, maxBytes: 1_000 })
    linkStatus.set(u, res.status)
  })
  for (const [u, status] of linkStatus) {
    if (status >= 400) {
      issues.push({
        severity: status >= 500 ? "high" : "medium",
        category: "crawl",
        check: "Broken internal link",
        url: u,
        detail: `Internal link returns HTTP ${status}.`,
        fix: status >= 500
          ? "Server error on a public URL — check the function logs in Vercel for this path."
          : "Fix or remove the link, or add a redirect to the correct page.",
      })
    }
  }

  // 7) per-page + site-level issue generation (shared checks, all groups on)
  const sitemapUrlSet = new Set(sitemapUrls.map((u) => { try { return new URL(u).toString() } catch { return u } }))
  for (const p of pages) {
    issues.push(...pageIssues(p, ALL_CHECK_GROUPS))
    // sitemap hygiene: an indexable sitemap must not list noindex pages
    if (sitemap.found && !p.indexable && p.status === 200 && sitemapUrlSet.has(p.url)) {
      issues.push({
        severity: "medium",
        category: "crawl",
        check: "Sitemap contains noindex URL",
        url: p.url,
        detail: "The page is listed in sitemap.xml but sends meta robots noindex — mixed signals for crawlers.",
        fix: 'Remove the URL from the sitemap or drop "noindex" so the page can be indexed.',
      })
    }
  }


  const { duplicateTitles, duplicateDescriptions } = findDuplicates(pages.map(({ url, title, description }) => ({ url, title, description })))
  for (const [, urls] of duplicateTitles) {
    issues.push({
      severity: "medium",
      category: "metadata",
      check: "Duplicate title",
      url: urls.join(" | "),
      detail: `${urls.length} pages share the same title tag.`,
      fix: "Give every page a unique title that reflects its specific content.",
    })
  }
  for (const [, urls] of duplicateDescriptions) {
    issues.push({
      severity: "low",
      category: "metadata",
      check: "Duplicate meta description",
      url: urls.join(" | "),
      detail: `${urls.length} pages share the same meta description.`,
      fix: "Write a distinct description per page.",
    })
  }

  // robots.txt / sitemap site-level issues
  if (!robots.found) {
    issues.push({
      severity: "medium",
      category: "crawl",
      check: "robots.txt missing",
      url: `${origin}/robots.txt`,
      detail: "robots.txt returned an error status.",
      fix: "Serve a robots.txt that allows public pages and declares the Sitemap URL.",
    })
  } else {
    if (robots.sitemaps.length === 0) {
      issues.push({
        severity: "medium",
        category: "crawl",
        check: "robots.txt has no Sitemap directive",
        url: `${origin}/robots.txt`,
        detail: "robots.txt exists but does not point search engines at a sitemap.",
        fix: 'Add a "Sitemap: <absolute sitemap URL>" line to robots.txt.',
      })
    }
    if (robots.blocksEverything) {
      issues.push({
        severity: "high",
        category: "crawl",
        check: "robots.txt blocks crawlers",
        url: `${origin}/robots.txt`,
        detail: "A user-agent group disallows the entire site.",
        fix: "Remove the blanket Disallow: / rule if the site should be indexed.",
      })
    }
  }
  if (!sitemap.found) {
    issues.push({
      severity: "high",
      category: "crawl",
      check: "sitemap.xml missing",
      url: `${origin}/sitemap.xml`,
      detail: `No XML sitemap is served (${sitemap.error}).`,
      fix: "Generate a sitemap listing all public, indexable URLs and reference it from robots.txt.",
    })
  } else {
    if (sitemap.urlCount === 0) {
      issues.push({
        severity: "medium",
        category: "crawl",
        check: "sitemap.xml is empty",
        url: `${origin}/sitemap.xml`,
        detail: "Sitemap exists but contains no <loc> URLs.",
        fix: "List every public, canonical, indexable URL in the sitemap.",
      })
    }
    if (sitemap.crossOriginUrls > 0) {
      issues.push({
        severity: "low",
        category: "crawl",
        check: "Sitemap contains cross-origin URLs",
        url: `${origin}/sitemap.xml`,
        detail: `${sitemap.crossOriginUrls} URLs use a different host than the site origin.`,
        fix: "Keep sitemap URLs on the canonical host (https://stream.playbeatdigital.store).",
      })
    }
  }

  const counts = {
    high: issues.filter((i) => i.severity === "high").length,
    medium: issues.filter((i) => i.severity === "medium").length,
    low: issues.filter((i) => i.severity === "low").length,
  }

  return {
    origin,
    startedAt,
    finishedAt: new Date().toISOString(),
    truncated,
    pages,
    issues,
    robots: {
      found: robots.found,
      sitemapDirectives: robots.sitemaps,
      blocksEverything: robots.blocksEverything,
      size: robotsSize,
      httpStatus: robotsRes.status,
      fetchMs: robotsRes.elapsedMs,
      sha256: robotsSha256,
    },
    sitemap,
    resources,
    counts,
  }
}

// ---------- scoped / resumable batch crawling (spec Part 8) ----------

export type CheckGroup = "crawl" | "metadata" | "content" | "social" | "structure"
export const ALL_CHECK_GROUPS: CheckGroup[] = ["crawl", "metadata", "content", "social", "structure"]

export interface CrawlBatchResult {
  pages: PageAudit[]
  issues: SeoIssue[]
  truncated: boolean // time budget hit before the whole list was audited
  elapsedMs: number
}

/** Groups of a batch result that a requested set of check groups allows. */
function groupAllowed(check: SeoIssue["category"], groups: CheckGroup[]): boolean {
  return groups.includes(check as CheckGroup)
}

/**
 * Audit an EXPLICIT list of URLs (same per-page checks as runCrawl, no link
 * discovery, robots.txt still respected). Built for the admin UI's resumable
 * batches: each call is bounded by BUDGET_MS and returns whatever completed
 * — the caller persists rows and continues with the remaining URLs.
 * Duplicate title/description detection is NOT done here (cross-batch);
 * the scan finalize step computes it over the stored pages.
 */
export async function crawlBatch(
  urls: string[],
  origin: string,
  opts: { checkGroups?: CheckGroup[]; budgetMs?: number; concurrency?: number } = {}
): Promise<CrawlBatchResult> {
  const groups = opts.checkGroups && opts.checkGroups.length > 0 ? opts.checkGroups : ALL_CHECK_GROUPS
  const budget = Math.min(opts.budgetMs ?? 40_000, 50_000)
  const start = Date.now()
  const issues: SeoIssue[] = []
  const pages: PageAudit[] = []
  let truncated = false

  // robots.txt once per batch (cheap, cache-friendly) — crawl group only
  let robots: RobotsRules = NO_ROBOTS
  if (groups.includes("crawl")) {
    const robotsRes = await safeFetch(`${origin}/robots.txt`, origin, { timeoutMs: FETCH_TIMEOUT_MS })
    if (robotsRes.ok && robotsRes.body !== null) robots = parseRobotsTxt(robotsRes.body)
  }

  let idx = 0
  await pooled(urls, opts.concurrency ?? CONCURRENCY, async (url) => {
    if (Date.now() - start > budget) {
      truncated = true
      return
    }
    const myIdx = idx++ // informational only; results are appended in-order below
    void myIdx
    const path = (() => {
      try {
        return new URL(url).pathname + new URL(url).search
      } catch {
        return "/"
      }
    })()
    if (robots.found && !robots.isAllowed(path, "StreamPlaySEOBot")) {
      pages.push(emptyAudit(url, ["disallowed by robots.txt"]))
      return
    }
    const res = await safeFetch(url, origin, { timeoutMs: FETCH_TIMEOUT_MS })
    const notes: string[] = []
    let parsed: ParsedPage | null = null
    if (res.body) {
      if (res.status === 200) parsed = parseHtml(res.body, url)
      else notes.push(`HTTP ${res.status}`)
    } else if (res.status === 200) {
      notes.push("non-HTML response")
    } else {
      notes.push(res.error ?? `HTTP ${res.status}`)
    }
    const audit: PageAudit = {
      url,
      status: res.status,
      ok: res.ok && !res.crossOriginRedirect,
      loadMs: res.elapsedMs,
      title: parsed?.title ?? "",
      titleLen: parsed?.title.length ?? 0,
      description: parsed?.description ?? "",
      descriptionLen: parsed?.description.length ?? 0,
      h1Count: parsed?.h1Count ?? 0,
      canonical: parsed?.canonical ?? "",
      canonicalSelf: !!parsed?.canonical && parsed.canonical === url,
      metaRobots: parsed?.metaRobots ?? "",
      xRobotsTag: res.xRobotsTag ?? "",
      indexable: !parsed || !/noindex/.test(parsed.metaRobots),
      lang: parsed?.lang ?? "",
      viewport: parsed?.viewport ?? false,
      ogTags: parsed?.ogTags ?? 0,
      twitterTags: parsed?.twitterTags ?? 0,
      favicon: parsed?.favicon ?? false,
      linksFound: parsed?.links.length ?? 0,
      internalLinks: parsed?.links.filter((l) => l.isSameOrigin && !l.isHash).length ?? 0,
      imgTotal: parsed?.imgTotal ?? 0,
      imgMissingAlt: parsed?.imgMissingAlt ?? 0,
      jsonldBlocks: parsed?.jsonldBlocks ?? 0,
      jsonldInvalid: parsed?.jsonldInvalid ?? 0,
      notes,
    }
    pages.push(audit)
    issues.push(...pageIssues(audit, groups))
  })

  return { pages, issues, truncated, elapsedMs: Date.now() - start }
}

function emptyAudit(url: string, notes: string[]): PageAudit {
  return {
    url,
    status: -1,
    ok: false,
    loadMs: 0,
    title: "",
    titleLen: 0,
    description: "",
    descriptionLen: 0,
    h1Count: 0,
    canonical: "",
    canonicalSelf: false,
    metaRobots: "",
    xRobotsTag: "",
    indexable: true,
    lang: "",
    viewport: false,
    ogTags: 0,
    twitterTags: 0,
    favicon: false,
    linksFound: 0,
    internalLinks: 0,
    imgTotal: 0,
    imgMissingAlt: 0,
    jsonldBlocks: 0,
    jsonldInvalid: 0,
    notes,
  }
}

/** Per-page issue checks shared by runCrawl and crawlBatch. */
function pageIssues(p: PageAudit, groups: CheckGroup[]): SeoIssue[] {
  const out: SeoIssue[] = []
  const has = (g: CheckGroup) => groups.includes(g)

  if (has("crawl") && p.status !== 200) {
    out.push({
      severity: "high",
      category: "crawl",
      check: "Page not reachable",
      url: p.url,
      detail: `Crawler received HTTP ${p.status}${p.notes.length ? ` (${p.notes.join(", ")})` : ""}.`,
      fix: "Make the page return 200 with content, or redirect to a working page.",
    })
  }
  if (has("crawl") && /noindex/.test(p.metaRobots)) {
    out.push({
      severity: "high",
      category: "crawl",
      check: "Page marked noindex",
      url: p.url,
      detail: `meta robots = "${p.metaRobots}" — search engines are told to exclude this page.`,
      fix: 'Remove "noindex" from the meta robots tag if this page should rank.',
    })
  }
  if (has("crawl") && /noindex/.test(p.xRobotsTag)) {
    out.push({
      severity: "high",
      category: "crawl",
      check: "noindex via X-Robots-Tag header",
      url: p.url,
      detail: `X-Robots-Tag response header = "${p.xRobotsTag}" — Google honours this header even when the meta robots tag is clean.`,
      fix: 'Remove "noindex" from the X-Robots-Tag header in the server/CDN response config if this page should rank.',
    })
  }
  if (has("metadata")) {
    if (!p.title) {
      out.push({
        severity: "high",
        category: "metadata",
        check: "Missing title",
        url: p.url,
        detail: "No <title> tag found — Google will invent a title from page text.",
        fix: "Add a unique, descriptive <title> (30–60 characters) in the app's metadata export.",
      })
    } else if (p.titleLen > 60) {
      out.push({
        severity: "low",
        category: "metadata",
        check: "Title longer than 60 chars",
        url: p.url,
        detail: `Title is ${p.titleLen} characters and may be truncated in results.`,
        fix: "Shorten the title to ≤60 characters while keeping the brand + key topic.",
      })
    } else if (p.titleLen < 15) {
      out.push({
        severity: "medium",
        category: "metadata",
        check: "Title very short",
        url: p.url,
        detail: `Title is only ${p.titleLen} characters.`,
        fix: "Make the title more descriptive (30–60 characters).",
      })
    }
    if (!p.description) {
      out.push({
        severity: "medium",
        category: "metadata",
        check: "Missing meta description",
        url: p.url,
        detail: "No meta description — search engines will snippet page text at will.",
        fix: "Add a 70–160 character meta description summarizing the page.",
      })
    } else if (p.descriptionLen > 160) {
      out.push({
        severity: "low",
        category: "metadata",
        check: "Meta description longer than 160 chars",
        url: p.url,
        detail: `Description is ${p.descriptionLen} characters; it will be truncated.`,
        fix: "Trim the description to ≤160 characters.",
      })
    }
    if (has("crawl") && !p.canonical) {
      out.push({
        severity: "medium",
        category: "metadata",
        check: "Missing canonical URL",
        url: p.url,
        detail: "No <link rel=canonical> — duplicate-URL variants may compete.",
        fix: "Add a self-referencing canonical link in the page metadata.",
      })
    } else if (has("crawl") && p.canonical && !p.canonicalSelf) {
      out.push({
        severity: "high",
        category: "metadata",
        check: "Canonical points elsewhere",
        url: p.url,
        detail: `Canonical is ${p.canonical} — this page delegates its ranking to another URL.`,
        fix: "Point the canonical at this page's own URL unless consolidation is intended.",
      })
    }
  }
  if (has("content")) {
    if (p.h1Count === 0) {
      out.push({
        severity: "medium",
        category: "content",
        check: "Missing H1",
        url: p.url,
        detail: "No <h1> heading found on the rendered HTML.",
        fix: "Add one <h1> that states the page's main topic.",
      })
    } else if (p.h1Count > 1) {
      out.push({
        severity: "low",
        category: "content",
        check: "Multiple H1 tags",
        url: p.url,
        detail: `${p.h1Count} <h1> elements found.`,
        fix: "Keep a single <h1>; demote the others to <h2>.",
      })
    }
  }
  if (has("structure") && !p.viewport) {
    out.push({
      severity: "medium",
      category: "structure",
      check: "Missing viewport meta",
      url: p.url,
      detail: "No viewport meta tag — mobile-friendly label at risk.",
      fix: 'Add <meta name="viewport" content="width=device-width, initial-scale=1">.',
    })
  }
  if (has("structure") && !p.lang) {
    out.push({
      severity: "low",
      category: "structure",
      check: "Missing html lang attribute",
      url: p.url,
      detail: "<html> has no lang attribute.",
      fix: 'Set lang="en" (or the site language) on the <html> element.',
    })
  }
  if (has("social") && p.ogTags < 3) {
    out.push({
      severity: "low",
      category: "social",
      check: "Incomplete Open Graph tags",
      url: p.url,
      detail: `Only ${p.ogTags}/4 core og: tags present.`,
      fix: "Add og:title, og:description, og:image and og:url for rich link previews.",
    })
  }
  if (has("social") && p.twitterTags < 2) {
    out.push({
      severity: "low",
      category: "social",
      check: "Incomplete Twitter Card tags",
      url: p.url,
      detail: `Only ${p.twitterTags}/4 twitter: tags present (twitter:card sets the preview type).`,
      fix: "Add twitter:card plus twitter:title/description/image so X/Twitter renders a rich preview.",
    })
  }
  if (has("content") && p.imgMissingAlt > 0) {
    out.push({
      severity: "low",
      category: "content",
      check: "Images missing alt text",
      url: p.url,
      detail: `${p.imgMissingAlt} of ${p.imgTotal} <img> elements have no alt attribute (or an empty one).`,
      fix: "Give every content image a short, factual alt text; mark decorative images with alt=\"\".",
    })
  }
  if (has("structure") && p.jsonldInvalid > 0) {
    out.push({
      severity: "medium",
      category: "structure",
      check: "Invalid structured data (JSON-LD)",
      url: p.url,
      detail: `${p.jsonldInvalid} of ${p.jsonldBlocks} JSON-LD blocks fail JSON.parse — search engines drop the whole block.`,
      fix: "Fix the JSON-LD syntax error so the structured data becomes parseable.",
    })
  }
  return out
}

/** Duplicate issues across a COMPLETED scan's stored pages. */
export function duplicateIssuesFor(
  pages: Array<Pick<PageAudit, "url" | "title" | "description">>
): SeoIssue[] {
  const issues: SeoIssue[] = []
  const { duplicateTitles, duplicateDescriptions } = findDuplicates(pages.map(({ url, title, description }) => ({ url, title, description })))
  for (const [, urls] of duplicateTitles) {
    issues.push({
      severity: "medium",
      category: "metadata",
      check: "Duplicate title",
      url: urls.join(" | "),
      detail: `${urls.length} pages share the same title tag.`,
      fix: "Give every page a unique title that reflects its specific content.",
    })
  }
  for (const [, urls] of duplicateDescriptions) {
    issues.push({
      severity: "low",
      category: "metadata",
      check: "Duplicate meta description",
      url: urls.join(" | "),
      detail: `${urls.length} pages share the same meta description.`,
      fix: "Write a distinct description per page.",
    })
  }
  return issues
}
