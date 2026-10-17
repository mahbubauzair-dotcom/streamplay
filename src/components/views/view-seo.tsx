"use client"

/**
 * SEO admin panel (/admin/seo) — admin-only module. Three tabs:
 *
 *   Audit          — self-origin technical crawl (quick or resumable scope
 *                    batches over the registry inventory), issues, history,
 *                    CSV export, PageSpeed Insights.
 *   Metadata       — page inventory + per-page editor + bulk tools
 *                    (components/seo/metadata-panel.tsx).
 *   Search Console — real GSC connection, reports, inspection, sitemaps
 *                    (components/seo/gsc-panel.tsx).
 *
 * Honesty rules: unavailable data is labeled unavailable; scan comparisons
 * ("improved from …") appear ONLY between two COMPLETED scans of the SAME
 * scope (the scope is stored with each scan's counts); nothing is ever
 * fabricated.
 */

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CircleAlert,
  Download,
  Gauge,
  Info,
  ListChecks,
  Play,
  RefreshCw,
  Search,
  Square,
  Timer,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { navigate } from "@/lib/router"
import { Card, CardTitle, IssueRow, Note, StatCard, fmtTime, type Issue, type Severity } from "@/components/seo/shared"
import { computeSiteScore, type PageStatus } from "@/lib/seo/score"
import { MetadataPanel } from "@/components/seo/metadata-panel"
import { GscPanel } from "@/components/seo/gsc-panel"

const TOKEN_KEY = "streamplay:admin-token"

// ---------- types mirroring the API ----------

interface PageRow {
  url: string
  status: number
  ok: boolean
  load_ms: number
  title: string
  title_len: number
  description: string
  description_len: number
  h1_count: number
  canonical: string
  canonical_self: boolean
  meta_robots: string
  x_robots_tag?: string
  indexable: boolean
  lang: string
  viewport: boolean
  og_tags: number
  twitter_tags?: number
  favicon: boolean
  links_found: number
  internal_links: number
  img_total?: number
  img_missing_alt?: number
  jsonld_blocks?: number
  jsonld_invalid?: number
  notes: string[]
}

export interface Scan {
  id: string
  origin: string
  started_at: string
  finished_at: string
  status: string
  duration_ms: number
  pages_crawled: number
  truncated: boolean
  counts: Record<Severity, number> & { scope?: string }
  robots_found: boolean
  sitemap_found: boolean
}

interface QuickScanResponse {
  scanId: string | null
  persisted: boolean
  persistenceHint: string | null
  origin: string
  scope: "quick"
  registryEligible?: number
  result: {
    pages: PageRow[]
    issues: Issue[]
    counts: Record<Severity, number>
    truncated: boolean
    startedAt: string
    finishedAt: string
    robots: {
      found: boolean
      sitemapDirectives: string[]
      blocksEverything: boolean
      httpStatus?: number
      fetchMs?: number
      sha256?: string
    }
    sitemap: {
      found: boolean
      urlCount: number
      httpStatus?: number
      contentType?: string
      bytes?: number
      fetchMs?: number
      lastmodSample?: string[]
    }
    resources: { url: string; status: number; ok: boolean; note: string }[]
  }
}

interface BatchScanResponse {
  scope: "inventory" | "urls"
  sessionId: string
  persisted: boolean
  persistenceHint: string | null
  totalUrls: number
  offset: number
  nextOffset: number
  done: boolean
  truncated: boolean
  elapsedMs: number
  pages: PageRow[]
  issues: Issue[]
  duplicateIssues: Issue[] | null
  counts: Record<Severity, number>
}

interface PsiData {
  available: boolean
  reason?: string
  strategy?: string
  performanceScore?: number | null
  lab?: { id: string; label: string; score: number | null }[]
  fieldData?: { available: boolean; overallCategory: string | null; metrics: { id: string; label: string; value: string; category: string }[] }
  suggestions?: { audit: string; title: string; displayValue: string; savingsMs: number }[]
  fetchedAt?: string
  cached?: boolean
}

const SEVERITIES: Severity[] = ["high", "medium", "low"]

const SCOPE_LABELS: Record<string, string> = {
  quick: "Quick crawl",
  landing: "Landings",
  movie: "Movies",
  series: "Series",
  channel: "Channels",
  category: "Categories",
}

// ---------- scan comparability (spec Part 11) ----------

/**
 * "Improved/up from" labels ONLY when both scans are complete, carry an
 * explicit scope marker, and the scope markers match. Anything else returns
 * null → the UI shows no comparison at all.
 */
export function comparableDelta(now: Scan, prev?: Scan): string | undefined {
  if (!prev) return undefined
  if (prev.status !== "complete" || now.status !== "complete") return undefined
  const sNow = now.counts?.scope
  const sPrev = prev.counts?.scope
  if (!sNow || !sPrev || sNow !== sPrev) return undefined
  const parts: string[] = []
  for (const sev of SEVERITIES) {
    const a = now.counts?.[sev] ?? 0
    const b = prev.counts?.[sev] ?? 0
    if (a !== b) parts.push(`${sev} ${a < b ? "↓" : "↑"}${Math.abs(a - b)}`)
  }
  return parts.length ? `vs previous same-scope scan: ${parts.join(", ")}` : "same as previous same-scope scan"
}

// ---------- main component ----------

export function ViewSeo() {
  const [token, setToken] = useState("")
  const [authed, setAuthed] = useState<boolean | null>(null)
  const [notConfigured, setNotConfigured] = useState(false)
  const [tab, setTab] = useState<"audit" | "metadata" | "gsc">("audit")

  const [scanning, setScanning] = useState(false)
  const [lastScan, setLastScan] = useState<QuickScanResponse | null>(null)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [scanHistory, setScanHistory] = useState<Scan[] | null>(null)
  const [storeUnavailable, setStoreUnavailable] = useState<string | null>(null)

  // batch state
  const [batchScope, setBatchScope] = useState<string>("")
  const [batchRunning, setBatchRunning] = useState(false)
  const [stopRequested, setStopRequested] = useState(false)
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number; issues: number; counts: Record<Severity, number> } | null>(null)
  const [batchIssues, setBatchIssues] = useState<Issue[]>([])
  const [batchPersisted, setBatchPersisted] = useState<boolean | null>(null)

  const [psi, setPsi] = useState<PsiData | null>(null)
  const [psiUrl, setPsiUrl] = useState("")
  const [psiStrategy, setPsiStrategy] = useState<"mobile" | "desktop">("mobile")
  const [psiBusy, setPsiBusy] = useState(false)

  // Page SEO Audit Results table state (spec Part 4)
  const [batchPages, setBatchPages] = useState<PageRow[]>([])
  const [pageFilter, setPageFilter] = useState("")
  const [pageStatusFilter, setPageStatusFilter] = useState<PageStatus | "all">("all")
  const [pageTypeFilter, setPageTypeFilter] = useState("")
  const [auditPage, setAuditPage] = useState(1)
  const [auditPageSize, setAuditPageSize] = useState(25)
  const [expandedPage, setExpandedPage] = useState<string | null>(null)
  const [overridesCount, setOverridesCount] = useState<number | null>(null)

  const [severityFilter, setSeverityFilter] = useState<Severity | "all">("all")
  const issuesRef = useRef<HTMLDivElement>(null)
  const stopRef = useRef(false)

  const auth = useCallback((t: string) => ({ Authorization: `Bearer ${t}` }), [])

  useEffect(() => {
    // deferred one tick: reads sessionStorage + probes the admin API without
    // cascading renders during the effect pass (react-hooks rule)
    queueMicrotask(() => {
      const saved = sessionStorage.getItem(TOKEN_KEY)
      if (saved) {
        setToken(saved)
        setAuthed(true)
      }
      void (async () => {
        try {
          const res = await fetch("/api/admin/seo/scans", { headers: saved ? { Authorization: `Bearer ${saved}` } : undefined })
          if (res.status === 401) {
            const d = (await res.json()) as { configured?: boolean }
            setNotConfigured(d.configured === false)
          }
        } catch {
          /* ignore */
        }
      })()
    })
  }, [])

  // handle OAuth return: #/admin/seo?gsc=ok|error&reason=...
  useEffect(() => {
    const h = window.location.hash
    const qIndex = h.indexOf("?")
    if (qIndex === -1) return
    const sp = new URLSearchParams(h.slice(qIndex + 1))
    const gsc = sp.get("gsc")
    if (!gsc) return
    if (gsc === "ok") toast.success("Google Search Console connected")
    else if (gsc === "denied") toast.error("Google consent was dismissed — connection not made")
    else if (gsc === "error") toast.error(`GSC connection failed: ${sp.get("reason") ?? "unknown"}`)
    window.history.replaceState(null, "", `${window.location.pathname}#/admin/seo`)
    window.dispatchEvent(new HashChangeEvent("hashchange"))
  }, [])

  const handle401 = () => {
    sessionStorage.removeItem(TOKEN_KEY)
    setAuthed(false)
    toast.error("Invalid admin token")
  }

  const loadHistory = useCallback(
    async (t: string) => {
      try {
        const res = await fetch("/api/admin/seo/scans", { headers: auth(t) })
        if (res.status === 401) return handle401()
        const data = (await res.json()) as { available?: boolean; reason?: string; scans?: Scan[] }
        if (data.available === false) setStoreUnavailable(data.reason ?? "storage unavailable")
        setScanHistory(data.scans ?? [])
      } catch {
        setScanHistory([])
        toast.error("Could not load scan history")
      }
    },
    [auth]
  )

  useEffect(() => {
    if (!authed || !token) return
    let cancelled = false
    queueMicrotask(() => {
      if (!cancelled) void loadHistory(token)
      // manual override count from real rows (spec Part 2 summary cards)
      void (async () => {
        try {
          const res = await fetch("/api/admin/seo/metadata?page=1&pageSize=10", { headers: auth(token) })
          if (!res.ok) return
          const d = (await res.json()) as { summary?: { bySource?: Record<string, number> } }
          const bs = d.summary?.bySource ?? {}
          if (!cancelled) setOverridesCount((bs["manual"] ?? 0) + (bs["partial-override"] ?? 0))
        } catch {
          /* count stays unknown — card shows — */
        }
      })()
    })
    return () => {
      cancelled = true
    }
  }, [authed, token, loadHistory])

  // ---------- quick audit ----------
  const runAudit = async () => {
    setScanning(true)
    setSeverityFilter("all")
    setBatchPages([])
    try {
      const res = await fetch("/api/admin/seo/scan", { method: "POST", headers: auth(token), body: "{}" })
      if (res.status === 401) return handle401()
      if (res.status === 429) {
        const d = (await res.json()) as { error?: string }
        toast.error(d.error ?? "Rate limited")
        return
      }
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string }
        toast.error(d.error ?? "Scan failed")
        return
      }
      const data = (await res.json()) as QuickScanResponse
      setLastScan(data)
      setPersisted(data.persisted)
      setBatchScope("")
      setBatchProgress(null)
      setBatchIssues([])
      setPsiUrl(data.result.pages[0]?.url ?? "")
      toast.success(
        `Scan complete — ${data.result.pages.length} URL(s), ${data.result.issues.length} issue(s)` +
          (data.result.truncated ? " (truncated at page limit)" : "")
      )
      if (data.persisted) void loadHistory(token)
    } catch {
      toast.error("Scan request failed")
    } finally {
      setScanning(false)
    }
  }

  // ---------- resumable scope audit ----------
  const runBatchAudit = async () => {
    if (!batchScope) return
    stopRef.current = false
    setStopRequested(false)
    setBatchRunning(true)
    setBatchIssues([])
    setBatchPages([])
    setBatchProgress({ done: 0, total: 0, issues: 0, counts: { high: 0, medium: 0, low: 0 } })
    setSeverityFilter("all")

    let sessionId: string | undefined
    let offset = 0
    let total = 0
    const counts = { high: 0, medium: 0, low: 0 }
    let issuesTotal = 0
    let pagesTotal = 0
    let persistedAll = true
    let storeNote: string | null = null

    try {
      while (true) {
        if (stopRef.current) {
          toast.info(`Stopped after ${pagesTotal} URLs — progress is saved; resume with the same scope.`)
          break
        }
        const body: Record<string, unknown> = {
          scope: "inventory",
          pageType: batchScope === "landing" ? "landing" : batchScope,
          offset,
          maxPages: 20,
        }
        if (sessionId) body.sessionId = sessionId
        const res = await fetch("/api/admin/seo/scan", {
          method: "POST",
          headers: { ...auth(token), "content-type": "application/json" },
          body: JSON.stringify(body),
        })
        if (res.status === 401) return handle401()
        if (!res.ok) {
          const d = (await res.json().catch(() => ({}))) as { error?: string }
          toast.error(d.error ?? "Batch failed")
          break
        }
        const data = (await res.json()) as BatchScanResponse
        sessionId = data.sessionId
        total = data.totalUrls
        offset = data.nextOffset
        pagesTotal += data.pages.length
        issuesTotal += data.issues.length
        counts.high += data.counts.high
        counts.medium += data.counts.medium
        counts.low += data.counts.low
        setBatchIssues((prev) => [...prev, ...data.issues])
        setBatchPages((prev) => [...prev, ...data.pages])
        setBatchProgress({ done: offset, total, issues: issuesTotal, counts: { ...counts } })
        if (data.persisted === false) {
          persistedAll = false
          storeNote = data.persistenceHint ?? null
        }
        if (data.done) {
          if (data.duplicateIssues && data.duplicateIssues.length > 0) {
            setBatchIssues((prev) => [...prev, ...data.duplicateIssues!])
          }
          toast.success(
            `Scope audit complete — ${offset}/${total} URLs, ${issuesTotal + (data.duplicateIssues?.length ?? 0)} issue(s)`
          )
          break
        }
      }
      setBatchPersisted(persistedAll)
      if (!persistedAll && storeNote) toast.error("Batch not persisted — " + storeNote)
      if (persistedAll) void loadHistory(token)
    } catch {
      toast.error("Batch scan request failed — progress up to the last saved batch is kept; resume anytime")
    } finally {
      setBatchRunning(false)
    }
  }

  const stopBatch = () => {
    stopRef.current = true
    setStopRequested(true)
  }

  // ---------- PageSpeed ----------
  const runPsi = async () => {
    setPsiBusy(true)
    setPsi(null)
    try {
      const res = await fetch("/api/admin/seo/pagespeed", {
        method: "POST",
        headers: { ...auth(token), "content-type": "application/json" },
        body: JSON.stringify({ url: psiUrl || undefined, strategy: psiStrategy }),
      })
      if (res.status === 401) return handle401()
      const data = (await res.json()) as PsiData
      setPsi(data)
      if (!data.available) toast.error(`PageSpeed: ${data.reason}`)
    } catch {
      toast.error("PageSpeed request failed")
    } finally {
      setPsiBusy(false)
    }
  }

  // ---------- CSV export (real results only) ----------
  const exportCsv = () => {
    const isBatch = batchScope && !batchRunning ? true : false
    const issues: Issue[] = isBatch ? batchIssues : lastScan?.result.issues ?? []
    const scopeLabel = isBatch ? SCOPE_LABELS[batchScope] ?? batchScope : "quick-crawl"
    if (issues.length === 0) {
      toast.error("Nothing to export yet — run an audit first")
      return
    }
    const esc = (s: unknown) => `"${String(s ?? "").replace(/"/g, '""')}"`
    const rows = [
      ["severity", "category", "check", "url", "detail", "fix", "scope"].join(","),
      ...issues.map((i) => [i.severity, i.category, i.check, i.url, i.detail, i.fix, scopeLabel].map(esc).join(",")),
    ]
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8" })
    const a = document.createElement("a")
    a.href = URL.createObjectURL(blob)
    a.download = `streamplay-seo-issues-${scopeLabel.replace(/\W+/g, "-")}-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
    toast.success(`Exported ${issues.length} issues to CSV (no credentials included)`)
  }

  const refreshData = async () => {
    await loadHistory(token)
    toast.success("Data refreshed from sources")
  }

  // Re-run = repeat the last real scan with the same scope (spec Part 2 actions)
  const rerunAudit = async () => {
    if (hasBatch || batchScope) {
      await runBatchAudit()
    } else {
      await runAudit()
    }
  }

  const hasBatch = batchScope !== "" && batchProgress !== null
  const activeIssues: Issue[] = hasBatch || batchRunning ? batchIssues : lastScan?.result.issues ?? []
  const activeCounts = hasBatch || batchRunning ? batchProgress?.counts ?? { high: 0, medium: 0, low: 0 } : lastScan?.result.counts
  const issues = activeIssues.filter((i) => severityFilter === "all" || i.severity === severityFilter)

  // ---------- real per-page audit results + internal score (spec Parts 2 & 4) ----------
  const activePages: PageRow[] = hasBatch || batchRunning ? batchPages : lastScan?.result.pages ?? []
  const pageIssuesByUrl = useMemo(() => {
    const m = new Map<string, Issue[]>()
    for (const i of activeIssues) {
      // duplicate/cross-page issues list several URLs joined by " | " — attach to each
      for (const u of i.url.split(" | ")) {
        const arr = m.get(u) ?? []
        arr.push(i)
        m.set(u, arr)
      }
    }
    return m
  }, [activeIssues])

  const pageTypeOf = (url: string): string => {
    try {
      const p = new URL(url).pathname
      if (p === "/") return "home"
      if (p === "/movies/") return "movies landing"
      if (p === "/webseries/") return "series landing"
      if (p === "/live-tv/") return "live-tv landing"
      if (/^\/movies\//.test(p)) return "movie"
      if (/^\/webseries\//.test(p)) return "series"
      if (/^\/live-tv\//.test(p)) return "channel"
      if (p === "/browse/" || p.startsWith("/browse")) return "browse"
      if (p === "/plans/" || p === "/devices/") return "landing"
      return "static"
    } catch {
      return "other"
    }
  }

  const siteScore = useMemo(() => {
    if (activePages.length === 0) return null
    return computeSiteScore(
      activePages.map((p) => ({
        url: p.url,
        status: p.status,
        // checks completed = the page returned 200 AND parseable HTML was extracted
        checksCompleted: p.status === 200 && (p.title_len > 0 || p.canonical !== "" || p.h1_count > 0),
        indexable: p.indexable,
      })),
      activeIssues.map((i) => ({ severity: i.severity, url: i.url.split(" | ")[0] })),
      { computedAt: lastScan?.result.finishedAt }
    )
  }, [activePages, activeIssues, lastScan])

  const filteredPages = useMemo(() => {
    const q = pageFilter.trim().toLowerCase()
    return activePages
      .map((p) => {
        const iss = pageIssuesByUrl.get(p.url) ?? []
        const status: PageStatus = iss.some((i) => i.severity === "high") ? "error" : iss.some((i) => i.severity === "medium") ? "warning" : "pass"
        return { p, iss, status, type: pageTypeOf(p.url) }
      })
      .filter(({ p, status, type }) => {
        if (pageStatusFilter !== "all" && status !== pageStatusFilter) return false
        if (pageTypeFilter && type !== pageTypeFilter) return false
        if (q && !(p.url.toLowerCase().includes(q) || p.title.toLowerCase().includes(q))) return false
        return true
      })
  }, [activePages, pageIssuesByUrl, pageFilter, pageStatusFilter, pageTypeFilter])

  const auditTotalPages = Math.max(1, Math.ceil(filteredPages.length / auditPageSize))
  const auditPageClamped = Math.min(auditPage, auditTotalPages)
  const auditRows = filteredPages.slice((auditPageClamped - 1) * auditPageSize, auditPageClamped * auditPageSize)
  const auditTypes = useMemo(() => [...new Set(activePages.map((p) => pageTypeOf(p.url)))].sort(), [activePages])

  // comparable-only delta labels
  const currentAsScan: Scan | undefined = useMemo(() => {
    if (lastScan && !hasBatch && !batchRunning) {
      return {
        id: lastScan.scanId ?? "unpersisted",
        origin: lastScan.origin,
        started_at: lastScan.result.startedAt,
        finished_at: lastScan.result.finishedAt,
        status: "complete",
        duration_ms: 0,
        pages_crawled: lastScan.result.pages.length,
        truncated: lastScan.result.truncated,
        counts: { ...lastScan.result.counts, scope: "quick" },
        robots_found: lastScan.result.robots.found,
        sitemap_found: lastScan.result.sitemap.found,
      }
    }
    return undefined
  }, [lastScan, hasBatch, batchRunning])
  const prevStored = scanHistory?.find((s) => s.status === "complete")
  const deltaLabel = currentAsScan ? comparableDelta(currentAsScan, prevStored) : undefined

  const lastScanTime = lastScan?.result.finishedAt ?? lastScan?.result.startedAt

  // ---- login gate ----
  if (!authed) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-md flex-col justify-center px-5 pb-10 pt-24">
        <div className="rounded-2xl glass p-6">
          <div className="mb-4 flex items-center gap-2 text-white">
            <Gauge className="h-5 w-5 text-[#ff567a]" />
            <h1 className="text-lg font-bold">SEO management</h1>
          </div>
          {notConfigured ? (
            <p className="text-[13px] leading-relaxed text-white/70">
              The admin API is not configured on this deployment. Set the{" "}
              <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[11px]">ADMIN_TOKEN</code> environment
              variable in Vercel and redeploy, then reload this page.
            </p>
          ) : (
            <>
              <p className="mb-4 text-[13px] leading-relaxed text-white/70">
                Enter the operator token (
                <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[11px]">ADMIN_TOKEN</code>) to manage
                SEO. Same token as the stream admin panel.
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  void (async () => {
                    const res = await fetch("/api/admin/seo/scans", { headers: auth(token) })
                    if (res.status === 401) return handle401()
                    sessionStorage.setItem(TOKEN_KEY, token)
                    setAuthed(true)
                  })()
                }}
                className="flex gap-2"
              >
                <Input
                  type="password"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="Admin token"
                  className="h-10 rounded-full border-white/10 bg-white/5"
                  aria-label="Admin token"
                />
                <Button type="submit" className="h-10 rounded-full bg-[#f0093a] px-5 hover:bg-[#d30734]">
                  Unlock
                </Button>
              </form>
            </>
          )}
        </div>
      </div>
    )
  }

  // ---- panel ----
  return (
    <div className="mx-auto max-w-7xl px-5 pb-10 pt-24 md:px-8">
      {/* header (spec Part 2) */}
      <p className="mb-1 text-[11px] text-white/40">Admin <span className="mx-1">/</span> Growth &amp; SEO <span className="mx-1">/</span> <span className="text-white/70">SEO Center</span></p>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Gauge className="h-6 w-6 text-[#ff567a]" /> SEO Center
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Live technical crawl, page metadata manager and Search Console data — real responses only, never estimated.
          </p>
          <p className="mt-0.5 text-[11px] text-white/35">
            {lastScanTime
              ? `Last scan ${fmtTime(lastScanTime)} · source: self-origin crawl${lastScan?.result.truncated ? " · page limit reached" : ""}${lastScan?.registryEligible != null ? ` · coverage: ${lastScan.result.pages.length}/${lastScan.registryEligible} eligible routes` : ""}`
              : "No scan yet on this session — stored scans are listed under Scan history."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={rerunAudit} disabled={scanning || batchRunning} className="rounded-full border-white/15 bg-white/5 hover:bg-white/10">
            <Play className="mr-1 h-4 w-4" /> {hasBatch ? "Re-run scoped audit" : "Re-run audit"}
          </Button>
          <Button variant="outline" onClick={() => issuesRef.current?.scrollIntoView({ behavior: "smooth" })} className="rounded-full border-white/15 bg-white/5 hover:bg-white/10">
            <ListChecks className="mr-1 h-4 w-4" /> View issues
          </Button>
          <Button variant="outline" onClick={refreshData} className="rounded-full border-white/15 bg-white/5 hover:bg-white/10">
            <RefreshCw className="mr-1 h-4 w-4" /> Refresh data
          </Button>
          <Button variant="ghost" onClick={() => navigate("#/admin/streams")} className="rounded-full text-white/70 hover:text-white">
            <ArrowLeft className="mr-1 h-4 w-4" /> Stream admin
          </Button>
        </div>
      </div>

      {/* tabs */}
      <div className="mb-5 flex gap-1 rounded-full border border-white/10 bg-white/[0.03] p-1">
        {(
          [
            ["audit", "Audit"],
            ["metadata", "Metadata"],
            ["gsc", "Search Console"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={cn(
              "flex-1 rounded-full px-4 py-2 text-[13px] font-medium transition-colors",
              tab === key ? "bg-[#f0093a] text-white" : "text-white/60 hover:text-white"
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "metadata" && <MetadataPanel token={token} />}
      {tab === "gsc" && <GscPanel token={token} />}

      {tab === "audit" && (
        <div>
          {storeUnavailable && (
            <Note tone="warn" icon={<Info className="h-4 w-4 flex-none" />}>
              Scan storage unavailable: {storeUnavailable}. Audits still run and display, but history/comparison is
              disabled. Run <code className="font-mono text-[11px]">supabase/schema-seo.sql</code> in the Supabase SQL
              Editor to enable storage.
            </Note>
          )}
          {persisted === false && lastScan && (
            <Note tone="warn" icon={<Info className="h-4 w-4 flex-none" />}>
              {lastScan.persistenceHint ?? "This scan was not persisted."}
            </Note>
          )}

          {/* action bar */}
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <Button onClick={runAudit} disabled={scanning || batchRunning} className="rounded-full bg-[#f0093a] px-5 hover:bg-[#d30734] disabled:opacity-50">
              {scanning ? <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> : <Play className="mr-2 h-4 w-4" />}
              {scanning ? "Crawling…" : "Run Quick Audit"}
            </Button>
            <select
              value={batchScope}
              onChange={(e) => setBatchScope(e.target.value)}
              disabled={batchRunning}
              className="h-9 rounded-full border border-white/15 bg-white/5 px-3 text-[12px] text-white/80"
              aria-label="Audit scope"
            >
              <option value="" className="bg-[#16181f]">Scoped audit — pick page type…</option>
              {["landing", "movie", "series", "channel", "category"].map((t) => (
                <option key={t} value={t} className="bg-[#16181f]">
                  {SCOPE_LABELS[t]}
                </option>
              ))}
            </select>
            <Button
              onClick={batchRunning ? stopBatch : runBatchAudit}
              disabled={!batchScope && !batchRunning}
              variant="outline"
              className="rounded-full border-white/15 bg-white/5 hover:bg-white/10 disabled:opacity-40"
            >
              {batchRunning ? (
                <>
                  <Square className="mr-2 h-3.5 w-3.5" /> Stop
                </>
              ) : (
                <>
                  <Timer className="mr-2 h-3.5 w-3.5" /> Run Scoped Audit
                </>
              )}
            </Button>
            <Button onClick={refreshData} variant="outline" className="rounded-full border-white/15 bg-white/5 hover:bg-white/10">
              <RefreshCw className="mr-2 h-4 w-4" /> Refresh Data
            </Button>
            <Button
              onClick={() => issuesRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
              variant="outline"
              className="rounded-full border-white/15 bg-white/5 hover:bg-white/10"
            >
              <ListChecks className="mr-2 h-4 w-4" /> View Issues
            </Button>
            <Button onClick={exportCsv} variant="outline" className="rounded-full border-white/15 bg-white/5 hover:bg-white/10">
              <Download className="mr-2 h-4 w-4" /> Export CSV
            </Button>
          </div>

          {batchRunning && batchProgress && (
            <Note tone="info" icon={<RefreshCw className="h-4 w-4 flex-none animate-spin" />}>
              Scoped audit in progress — {batchProgress.done}
              {batchProgress.total ? ` / ${batchProgress.total}` : ""} URLs audited, {batchProgress.issues} issues so
              far. Large scopes run as resumable batches; stopping keeps saved progress.
              {stopRequested && " (stopping after the current batch…)"}
            </Note>
          )}
          {batchPersisted === false && (
            <Note tone="warn" icon={<Info className="h-4 w-4 flex-none" />}>
              Batch results were not persisted (storage unavailable) — history and duplicates are disabled for this run.
            </Note>
          )}

          {/* summary cards (spec Part 2: score, pages, pass/warning/error, overrides) */}
          <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
            <StatCard
              label="SEO score (internal)"
              value={siteScore?.score != null ? String(siteScore.score) : "—"}
              sub={
                siteScore
                  ? `${siteScore.eligiblePages} eligible · ${siteScore.excludedPages} excluded`
                  : "calculated after a scan"
              }
              tone={siteScore?.score == null ? "neutral" : siteScore.score >= 80 ? "good" : siteScore.score >= 50 ? "warn" : "bad"}
            />
            <StatCard
              label="Pages audited"
              value={batchRunning || hasBatch ? String(batchProgress?.done ?? 0) : lastScan ? String(lastScan.result.pages.length) : "—"}
              sub={
                batchRunning || hasBatch
                  ? batchProgress?.total
                    ? `of ${batchProgress.total} eligible · ${SCOPE_LABELS[batchScope] ?? batchScope}`
                    : "scope audit running"
                  : lastScan
                    ? lastScan.result.truncated
                      ? "page limit reached"
                      : "quick crawl"
                    : "run an audit"
              }
            />
            <StatCard
              label="Pass"
              value={siteScore ? String(siteScore.pass) : "—"}
              tone={siteScore && siteScore.pass > 0 ? "good" : "neutral"}
            />
            <StatCard
              label="Warning (pages)"
              value={siteScore ? String(siteScore.warning) : "—"}
              tone={siteScore && siteScore.warning > 0 ? "warn" : "neutral"}
            />
            <StatCard
              label="Error (pages)"
              value={siteScore ? String(siteScore.error) : "—"}
              tone={siteScore && siteScore.error > 0 ? "bad" : siteScore ? "good" : "neutral"}
            />
            <StatCard
              label="Manual overrides"
              value={overridesCount != null ? String(overridesCount) : "—"}
              sub="rows in seo_metadata_overrides"
            />
          </div>

          {/* score formula + weights — fully documented, internal guidance only */}
          {siteScore && (
            <details className="mb-6 rounded-xl border border-white/10 bg-white/[0.02] p-3 text-[12px] text-white/60">
              <summary className="cursor-pointer text-[12px] font-semibold text-white/75">
                How the SEO score is calculated (internal guidance — not a Google ranking score)
              </summary>
              <div className="mt-2 space-y-1.5 leading-relaxed">
                <p><span className="text-white/40">Formula:</span> <code className="font-mono text-[11px] text-white/80">{siteScore.formula}</code></p>
                <p><span className="text-white/40">Weights:</span> high −20 · medium −5 · low −2 · page floor 0 · site score = mean of eligible pages</p>
                <p><span className="text-white/40">Eligible pages:</span> crawled pages whose checks completed (HTTP 200 + parseable HTML). Excluded: {siteScore.excludedPages === 0 ? "none" : siteScore.excluded.map((e) => `${new URL(e.url).pathname} (${e.reason})`).join(", ")}</p>
                <p><span className="text-white/40">Computed at:</span> {fmtTime(siteScore.computedAt)} — recalculated after every completed scan from the real responses.</p>
                <p className="text-white/35">Display bands (≥80 healthy, 50–79 needs work, &lt;50 critical) are internal guidance only and are never presented as a Google metric.</p>
              </div>
            </details>
          )}

          {/* Sitemap Center (spec Part 3 & 10) — live fetch evidence + coverage */}
          {lastScan && !batchRunning && !hasBatch && (
            <div className="mb-6 grid gap-3 md:grid-cols-2">
              <Card>
                <CardTitle icon={<Search className="h-4 w-4" />} label="robots.txt" source="live fetch" time={lastScanTime} />
                <div className="space-y-1 text-[13px] text-white/80">
                  <p className="flex items-start gap-2">
                    {lastScan.result.robots.found ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 flex-none text-emerald-400" />
                    ) : (
                      <CircleAlert className="mt-0.5 h-4 w-4 flex-none text-[#ff688d]" />
                    )}
                    <span>
                      HTTP {lastScan.result.robots.httpStatus ?? "—"}
                      {lastScan.result.robots.fetchMs != null ? ` · ${lastScan.result.robots.fetchMs}ms` : ""}
                      {lastScan.result.robots.sha256 ? ` · sha256 ${lastScan.result.robots.sha256.slice(0, 12)}…` : ""}
                      {lastScan.result.robots.found ? " · found" : " · could not be fetched"}
                    </span>
                  </p>
                  <p className="pl-6 text-[12px] text-white/60">
                    Sitemap directives:{" "}
                    {lastScan.result.robots.sitemapDirectives.length > 0 ? (
                      lastScan.result.robots.sitemapDirectives.map((s) => (
                        <span key={s} className="mr-1 break-all font-mono text-[11px] text-[#8ab4f8]">
                          {s}
                        </span>
                      ))
                    ) : (
                      <span className="text-[#f7bd63]">none — add a &quot;Sitemap:&quot; line</span>
                    )}
                  </p>
                  {lastScan.result.robots.blocksEverything && (
                    <p className="pl-6 text-[12px] text-[#ff688d]">A blanket Disallow blocks all crawlers.</p>
                  )}
                </div>
              </Card>
              <Card>
                <CardTitle icon={<ListChecks className="h-4 w-4" />} label="sitemap.xml" source="live fetch" time={lastScanTime} />
                <div className="space-y-1 text-[13px] text-white/80">
                  <p className="flex items-start gap-2">
                    {lastScan.result.sitemap.found ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 flex-none text-emerald-400" />
                    ) : (
                      <CircleAlert className="mt-0.5 h-4 w-4 flex-none text-[#ff688d]" />
                    )}
                    <span>
                      HTTP {lastScan.result.sitemap.httpStatus ?? "—"}
                      {lastScan.result.sitemap.contentType ? ` · ${lastScan.result.sitemap.contentType.split(";")[0]}` : ""}
                      {lastScan.result.sitemap.bytes != null ? ` · ${(lastScan.result.sitemap.bytes / 1024).toFixed(1)} KB` : ""}
                      {lastScan.result.sitemap.fetchMs != null ? ` · ${lastScan.result.sitemap.fetchMs}ms` : ""}
                      {" · "}
                      {lastScan.result.sitemap.urlCount} URL(s)
                    </span>
                  </p>
                  {(lastScan.result.sitemap.lastmodSample?.length ?? 0) > 0 && (
                    <p className="pl-6 text-[11px] text-white/45">
                      lastmod sample: {lastScan.result.sitemap.lastmodSample!.join(" · ")} (only URLs that declare one)
                    </p>
                  )}
                  {lastScan.registryEligible != null && (
                    <p className="pl-6 text-[11px] text-white/45">
                      Coverage: sitemap {lastScan.result.sitemap.urlCount} vs eligible canonical routes{" "}
                      {lastScan.registryEligible} vs audited {lastScan.result.pages.length}
                      {lastScan.result.pages.length > 0 && lastScan.registryEligible > 0
                        ? ` · audited coverage ${(Math.min(100, (lastScan.result.pages.length / lastScan.registryEligible) * 100)).toFixed(1)}%`
                        : ""}
                    </p>
                  )}
                </div>
              </Card>
            </div>
          )}

          {/* Page SEO Audit Results — every audited page (spec Part 4) */}
          <div className="mb-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold">Page SEO Audit Results</h2>
                <p className="text-[11px] text-white/40">
                  {activePages.length > 0
                    ? `${activePages.length} page(s) from the ${batchRunning || hasBatch ? `${SCOPE_LABELS[batchScope] ?? batchScope} audit` : "quick crawl"} — every audited page appears here.`
                    : "Not audited yet — rows appear after a real scan."}
                </p>
              </div>
              {activePages.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    value={pageFilter}
                    onChange={(e) => {
                      setPageFilter(e.target.value)
                      setAuditPage(1)
                    }}
                    placeholder="Filter by URL or title…"
                    className="h-8 w-56 rounded-full border-white/10 bg-white/5 text-[12px]"
                    aria-label="Filter audit pages"
                  />
                  <select
                    value={pageStatusFilter}
                    onChange={(e) => {
                      setPageStatusFilter(e.target.value as PageStatus | "all")
                      setAuditPage(1)
                    }}
                    className="h-8 rounded-full border border-white/10 bg-white/5 px-2 text-[12px] text-white/80"
                    aria-label="Filter by status"
                  >
                    <option value="all" className="bg-[#16181f]">All statuses</option>
                    <option value="pass" className="bg-[#16181f]">Pass</option>
                    <option value="warning" className="bg-[#16181f]">Warning</option>
                    <option value="error" className="bg-[#16181f]">Error</option>
                  </select>
                  <select
                    value={pageTypeFilter}
                    onChange={(e) => {
                      setPageTypeFilter(e.target.value)
                      setAuditPage(1)
                    }}
                    className="h-8 rounded-full border border-white/10 bg-white/5 px-2 text-[12px] text-white/80"
                    aria-label="Filter by page type"
                  >
                    <option value="" className="bg-[#16181f]">All types</option>
                    {auditTypes.map((t) => (
                      <option key={t} value={t} className="bg-[#16181f]">{t}</option>
                    ))}
                  </select>
                  <select
                    value={auditPageSize}
                    onChange={(e) => {
                      setAuditPageSize(Number(e.target.value))
                      setAuditPage(1)
                    }}
                    className="h-8 rounded-full border border-white/10 bg-white/5 px-2 text-[12px] text-white/80"
                    aria-label="Rows per page"
                  >
                    {[25, 50, 100].map((n) => (
                      <option key={n} value={n} className="bg-[#16181f]">{n} / page</option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {activePages.length === 0 ? (
              <Card>
                <p className="py-6 text-center text-sm text-white/50">
                  Not audited — run the quick audit or a scoped audit to crawl real pages and list them here.
                </p>
              </Card>
            ) : filteredPages.length === 0 ? (
              <Card>
                <p className="py-6 text-center text-sm text-white/50">No pages match the current filters.</p>
              </Card>
            ) : (
              <Card className="overflow-x-auto p-0">
                <table className="w-full text-left text-[12px]">
                  <thead>
                    <tr className="border-b border-white/10 text-white/50">
                      <th className="px-4 py-2.5 font-medium">URL / type</th>
                      <th className="px-4 py-2.5 font-medium">SEO title (chars)</th>
                      <th className="px-4 py-2.5 font-medium">Description (chars)</th>
                      <th className="px-4 py-2.5 font-medium">HTTP</th>
                      <th className="px-4 py-2.5 font-medium">Canonical</th>
                      <th className="px-4 py-2.5 font-medium">Issues</th>
                      <th className="px-4 py-2.5 font-medium">Status</th>
                      <th className="px-4 py-2.5 font-medium"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditRows.map(({ p, iss, status, type }) => (
                      <Fragment key={p.url}>
                        <tr className="border-b border-white/5 align-top last:border-0">
                          <td className="max-w-[280px] px-4 py-2.5">
                            <span className="block truncate font-mono text-[11px] text-white/85" title={p.url}>{p.url}</span>
                            <span className="text-[10px] text-white/40">{type}{p.indexable ? "" : " · noindex"}{p.load_ms ? ` · ${p.load_ms}ms` : ""}</span>
                          </td>
                          <td className="max-w-[220px] px-4 py-2.5">
                            <span className="block truncate text-white/80" title={p.title}>{p.title || <span className="text-[#ff688d]">missing</span>}</span>
                            <span className="text-[10px] text-white/40">{p.title_len}</span>
                          </td>
                          <td className="max-w-[220px] px-4 py-2.5">
                            <span className="block truncate text-white/70" title={p.description}>{p.description || <span className="text-[#f7bd63]">missing</span>}</span>
                            <span className="text-[10px] text-white/40">{p.description_len}</span>
                          </td>
                          <td className="px-4 py-2.5">{p.status === -1 ? <span className="text-[#ff688d]">n/a</span> : p.status}</td>
                          <td className="px-4 py-2.5">
                            {p.canonical ? (p.canonical_self ? <span className="text-emerald-400">self</span> : <span className="text-[#ff688d]" title={p.canonical}>elsewhere</span>) : <span className="text-[#f7bd63]">none</span>}
                          </td>
                          <td className="px-4 py-2.5">{iss.length}</td>
                          <td className="px-4 py-2.5">
                            <span
                              className={cn(
                                "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                                status === "pass" ? "bg-emerald-500/15 text-emerald-300" : status === "warning" ? "bg-[#f5a5241f] text-[#f7bd63]" : "bg-[#f0093a1f] text-[#ff688d]"
                              )}
                            >
                              {status}
                            </span>
                          </td>
                          <td className="px-4 py-2.5">
                            <button
                              onClick={() => setExpandedPage(expandedPage === p.url ? null : p.url)}
                              className="rounded-full border border-white/15 px-2.5 py-1 text-[10px] text-white/70 hover:bg-white/10"
                            >
                              {expandedPage === p.url ? "Hide" : "Details"}
                            </button>
                          </td>
                        </tr>
                        {expandedPage === p.url && (
                          <tr className="border-b border-white/5 bg-white/[0.02] last:border-0">
                            <td colSpan={8} className="px-4 py-3">
                              <div className="grid gap-2 text-[11px] text-white/60 md:grid-cols-2">
                                <p><span className="text-white/40">H1 count:</span> {p.h1_count} · <span className="text-white/40">lang:</span> {p.lang || "—"} · <span className="text-white/40">viewport:</span> {String(p.viewport)}</p>
                                <p><span className="text-white/40">OG tags:</span> {p.og_tags}/4 · <span className="text-white/40">favicon:</span> {String(p.favicon)}</p>
                                <p><span className="text-white/40">Images without alt:</span> {p.img_missing_alt ?? 0}/{p.img_total ?? 0} · <span className="text-white/40">JSON-LD blocks:</span> {p.jsonld_blocks ?? 0} (invalid: {p.jsonld_invalid ?? 0})</p>
                                <p><span className="text-white/40">Robots:</span> {p.meta_robots || "default"}{p.x_robots_tag ? <> · <span className="text-white/40">X-Robots-Tag:</span> {p.x_robots_tag}</> : null} · <span className="text-white/40">OG:</span> {p.og_tags}/4 · <span className="text-white/40">Twitter:</span> {p.twitter_tags ?? 0}/4 · <span className="text-white/40">links:</span> {p.internal_links}/{p.links_found} internal</p>
                                {p.notes.length > 0 && <p className="md:col-span-2"><span className="text-white/40">Crawler notes:</span> {p.notes.join(", ")}</p>}
                              </div>
                              {iss.length > 0 && (
                                <div className="mt-2 space-y-2">
                                  <p className="text-[11px] font-semibold text-white/70">Issues on this page ({iss.length}):</p>
                                  {iss.map((i, idx) => (
                                    <IssueRow key={`${p.url}-${idx}`} issue={i} token={token} />
                                  ))}
                                </div>
                              )}
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
                <div className="flex items-center justify-between border-t border-white/10 px-4 py-2 text-[11px] text-white/45">
                  <span>
                    Showing {filteredPages.length === 0 ? 0 : (auditPageClamped - 1) * auditPageSize + 1}–
                    {Math.min(auditPageClamped * auditPageSize, filteredPages.length)} of {filteredPages.length}
                  </span>
                  <span className="flex gap-1">
                    <button
                      onClick={() => setAuditPage(Math.max(1, auditPageClamped - 1))}
                      disabled={auditPageClamped <= 1}
                      className="rounded-full border border-white/15 px-2.5 py-1 disabled:opacity-30"
                    >
                      Prev
                    </button>
                    <span className="px-2 py-1">{auditPageClamped} / {auditTotalPages}</span>
                    <button
                      onClick={() => setAuditPage(Math.min(auditTotalPages, auditPageClamped + 1))}
                      disabled={auditPageClamped >= auditTotalPages}
                      className="rounded-full border border-white/15 px-2.5 py-1 disabled:opacity-30"
                    >
                      Next
                    </button>
                  </span>
                </div>
              </Card>
            )}
          </div>

          {/* issues */}
          <div ref={issuesRef} className="mb-6 scroll-mt-24">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold">
                Issues ({issues.length})
                {activeCounts
                  ? ` — high ${activeCounts.high ?? 0} · medium ${activeCounts.medium ?? 0} · low ${activeCounts.low ?? 0}`
                  : ""}
                {batchRunning || hasBatch ? ` — ${SCOPE_LABELS[batchScope] ?? "scope"} audit` : lastScan ? " — quick crawl" : ""}
              </h2>
              <div className="flex gap-1">
                {(["all", "high", "medium", "low"] as const).map((s) => (
                  <button
                    key={s}
                    onClick={() => setSeverityFilter(s)}
                    className={cn(
                      "rounded-full px-3 py-1 text-[11px] font-medium capitalize transition-colors",
                      severityFilter === s ? "bg-[#f0093a] text-white" : "bg-white/5 text-white/60 hover:bg-white/10"
                    )}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            {activeIssues.length === 0 && !batchRunning ? (
              <Card>
                <p className="py-6 text-center text-sm text-white/50">
                  {batchRunning
                    ? "Collecting issues…"
                    : lastScan || hasBatch
                      ? "No issues in the latest scan."
                      : "No audit yet — press Run Quick Audit, or pick a page type and Run Scoped Audit, to crawl this site and collect real issues."}
                </p>
              </Card>
            ) : (
              <div className="max-h-[500px] space-y-2 overflow-y-auto pr-1">
                {issues.map((i, idx) => (
                  <IssueRow key={`${i.check}-${i.url}-${idx}`} issue={i} />
                ))}
              </div>
            )}
          </div>

          {/* scan history */}
          <div className="mb-6">
            <h2 className="mb-3 text-lg font-bold">Scan history</h2>
            {!scanHistory ? (
              <Card>
                <p className="py-4 text-center text-sm text-white/50">Loading…</p>
              </Card>
            ) : scanHistory.length === 0 ? (
              <Card>
                <p className="py-4 text-center text-sm text-white/50">
                  No stored scans yet{persisted === false ? " (enable scan storage to keep history)" : ""}.
                </p>
              </Card>
            ) : (
              <Card className="overflow-x-auto p-0">
                <table className="w-full text-left text-[12px]">
                  <thead>
                    <tr className="border-b border-white/10 text-white/50">
                      <th className="px-4 py-2.5 font-medium">When</th>
                      <th className="px-4 py-2.5 font-medium">Scope</th>
                      <th className="px-4 py-2.5 font-medium">Pages</th>
                      <th className="px-4 py-2.5 font-medium">High</th>
                      <th className="px-4 py-2.5 font-medium">Medium</th>
                      <th className="px-4 py-2.5 font-medium">Low</th>
                      <th className="px-4 py-2.5 font-medium">Duration</th>
                    </tr>
                  </thead>
                  <tbody>
                    {scanHistory.map((s, idx) => {
                      const prev = scanHistory[idx + 1]
                      const delta = comparableDelta(s, prev)
                      return (
                        <tr key={s.id} className="border-b border-white/5 last:border-0">
                          <td className="px-4 py-2.5 text-white/80">{fmtTime(s.started_at)}</td>
                          <td className="px-4 py-2.5">
                            <span className={cn("rounded-full px-2 py-0.5 text-[10px]", s.counts?.scope ? "bg-white/10 text-white/70" : "text-white/30")}>
                              {s.counts?.scope ? SCOPE_LABELS[s.counts.scope] ?? s.counts.scope : "older scan (no scope)"}
                            </span>
                            {s.status !== "complete" && <span className="ml-1 text-[10px] text-[#f7bd63]">{s.status}</span>}
                          </td>
                          <td className="px-4 py-2.5">
                            {s.pages_crawled}
                            {s.truncated ? "+" : ""}
                          </td>
                          <td className="px-4 py-2.5">{s.counts?.high ?? 0}</td>
                          <td className="px-4 py-2.5">{s.counts?.medium ?? 0}</td>
                          <td className="px-4 py-2.5">{s.counts?.low ?? 0}</td>
                          <td className="px-4 py-2.5 text-white/60" title={delta ?? undefined}>
                            {(s.duration_ms / 1000).toFixed(1)}s
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </Card>
            )}
            <p className="mt-2 text-[10px] text-white/35">
              Comparisons (↓/↑) are shown only between completed scans of the same scope. Scans recorded before scope
              tracking show no comparisons.
            </p>
          </div>

          {/* pagespeed */}
          <div className="mb-6">
            <h2 className="mb-1 text-lg font-bold">Google PageSpeed Insights</h2>
            <p className="mb-3 text-[11px] text-white/40">
              Source: official PageSpeed Insights API v5 · server-side · {fmtTime(psi?.fetchedAt)}
              {psi?.cached ? " · cached" : ""}
            </p>
            <Card>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <Input
                  value={psiUrl}
                  onChange={(e) => setPsiUrl(e.target.value)}
                  placeholder="https://stream.playbeatdigital.store/"
                  className="h-9 max-w-md flex-1 rounded-full border-white/10 bg-white/5"
                  aria-label="URL to analyze"
                />
                <div className="flex overflow-hidden rounded-full border border-white/15">
                  {(["mobile", "desktop"] as const).map((s) => (
                    <button
                      key={s}
                      onClick={() => setPsiStrategy(s)}
                      className={cn("px-3 py-1.5 text-[11px] capitalize", psiStrategy === s ? "bg-[#f0093a] text-white" : "text-white/60 hover:bg-white/10")}
                    >
                      {s}
                    </button>
                  ))}
                </div>
                <Button onClick={runPsi} disabled={psiBusy} className="rounded-full bg-[#f0093a] px-4 hover:bg-[#d30734] disabled:opacity-50">
                  {psiBusy ? <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> : <Gauge className="mr-2 h-4 w-4" />}
                  {psiBusy ? "Analyzing (10–30 s)…" : "Analyze"}
                </Button>
              </div>

              {psiBusy && <p className="py-4 text-center text-sm text-white/50">Running Lighthouse on Google&apos;s servers…</p>}
              {!psiBusy && !psi && (
                <p className="py-4 text-center text-sm text-white/50">
                  Pick a page and run an analysis — results include all four Lighthouse scores, Core Web Vitals (when
                  field data exists) and top recommendations.
                </p>
              )}
              {!psiBusy && psi && !psi.available && (
                <Note tone="warn" icon={<AlertTriangle className="h-4 w-4 flex-none" />}>PageSpeed unavailable: {psi.reason}</Note>
              )}
              {!psiBusy && psi?.available && (
                <div>
                  <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
                    {(psi.lab ?? []).map((c) => (
                      <div key={c.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-center">
                        <div className={cn("text-3xl font-bold", c.score == null ? "text-white/50" : c.score >= 0.9 ? "text-emerald-400" : c.score >= 0.5 ? "text-[#f5a524]" : "text-[#f0093a]")}>
                          {c.score == null ? "—" : Math.round(c.score * 100)}
                        </div>
                        <div className="mt-1 text-[11px] text-white/50">{c.label}</div>
                      </div>
                    ))}
                  </div>
                  <div className="mb-4 rounded-xl border border-white/10 bg-white/[0.03] p-3">
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-white/50">
                      Core Web Vitals — real-user field data (CrUX, lab metrics above are NOT real-user data)
                    </p>
                    {psi.fieldData?.available ? (
                      <div className="flex flex-wrap gap-2">
                        {psi.fieldData.metrics.map((m) => (
                          <span
                            key={m.id}
                            className={cn(
                              "rounded-full px-2.5 py-1 text-[11px]",
                              m.category === "good" ? "bg-emerald-400/15 text-emerald-300" : m.category === "ni" ? "bg-[#f5a5241f] text-[#f7bd63]" : "bg-[#f0093a1f] text-[#ff688d]"
                            )}
                          >
                            {m.label}: <span className="font-mono">{m.value}</span>
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[12px] text-white/60">
                        No real-user (CrUX) field data exists for this URL yet — Google hasn&apos;t collected enough
                        traffic for it. Lab metrics above still apply.
                      </p>
                    )}
                  </div>
                  {(psi.suggestions?.length ?? 0) > 0 && (
                    <div>
                      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-white/50">Top opportunities</p>
                      <ul className="space-y-1.5">
                        {psi.suggestions!.map((s) => (
                          <li key={s.audit} className="flex items-start justify-between gap-3 text-[13px]">
                            <span className="text-white/80">
                              {s.title}
                              {s.displayValue ? <span className="ml-2 text-white/40">{s.displayValue}</span> : null}
                            </span>
                            <span className="flex-none font-mono text-[11px] text-[#f7bd63]">~{Math.round(s.savingsMs)}ms</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  )
}
