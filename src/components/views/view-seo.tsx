"use client"

/**
 * SEO Audit admin panel (#/admin/seo) — admin-only module alongside
 * #/admin/streams. Reuses the same token gate (ADMIN_TOKEN, kept in
 * sessionStorage; every API call re-checks it server-side).
 *
 * Three real data sources, each labeled in the UI with its last-updated time:
 *   1. Self-origin technical crawl (robots.txt, sitemap.xml, pages, links)
 *   2. Google PageSpeed Insights API v5 (per-URL, on demand)
 *   3. Google Search Console API v3 (OAuth; shows "not connected" honestly
 *      until the owner completes the Google Cloud setup)
 *
 * Nothing is fabricated: unavailable data is labeled unavailable, zero rows
 * from Google are labeled as zero-with-caveat, and scans the DB could not
 * store are marked persisted:false.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CircleAlert,
  Download,
  ExternalLink,
  Gauge,
  Info,
  ListChecks,
  Play,
  RefreshCw,
  Search,
  Timer,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { navigate } from "@/lib/router"

const TOKEN_KEY = "streamplay:admin-token"

// ---------- types mirroring the API ----------

type Severity = "high" | "medium" | "low"

interface Issue {
  id?: number
  severity: Severity
  category: string
  check: string
  url: string
  detail: string
  fix: string
}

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
  indexable: boolean
  lang: string
  viewport: boolean
  og_tags: number
  favicon: boolean
  links_found: number
  internal_links: number
  notes: string[]
}

interface Scan {
  id: string
  origin: string
  started_at: string
  finished_at: string
  status: string
  duration_ms: number
  pages_crawled: number
  truncated: boolean
  counts: Record<Severity, number>
  robots_found: boolean
  sitemap_found: boolean
}

interface ScanResponse {
  scanId: string | null
  persisted: boolean
  persistenceHint: string | null
  origin: string
  result: {
    pages: PageRow[]
    issues: Issue[]
    counts: Record<Severity, number>
    truncated: boolean
    startedAt: string
    finishedAt: string
    robots: { found: boolean; sitemapDirectives: string[]; blocksEverything: boolean }
    sitemap: { found: boolean; urlCount: number }
    resources: { url: string; status: number; ok: boolean; note: string }[]
  }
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

interface GscStateInfo {
  status: "not_configured" | "not_connected" | "error" | "connected"
  reason?: string
  setupHint?: string
}

interface GscSnapshot {
  property: string
  permissionLevel: string
  fetchedAt: string
  rangeDays: number
  totals: { clicks: number; impressions: number; ctr: number; position: number } | null
  zeroNote: string | null
  topQueries: { keys: string[]; clicks: number; impressions: number; ctr: number; position: number }[]
  topPages: { keys: string[]; clicks: number; impressions: number; ctr: number; position: number }[]
  sitemaps: { path: string; lastSubmitted: string | null; isPending: boolean; errors: number; warnings: number }[]
  homepageInspection: { coverageState: string | null; indexingState: string | null; robotsTxtState: string | null; canonicalUrl: string | null; verdict: string | null } | null
  inspectionNote: string | null
}

// ---------- small helpers ----------

function fmtTime(iso: string | undefined): string {
  if (!iso) return "—"
  try {
    return new Date(iso).toLocaleString()
  } catch {
    return iso
  }
}

const SEV_STYLE: Record<Severity, { dot: string; chip: string; label: string }> = {
  high: { dot: "bg-[#f0093a]", chip: "bg-[#f0093a1f] text-[#ff688d]", label: "High" },
  medium: { dot: "bg-[#f5a524]", chip: "bg-[#f5a5241f] text-[#f7bd63]", label: "Medium" },
  low: { dot: "bg-[#7c8797]", chip: "bg-[#7c879726] text-[#a8b3c2]", label: "Low" },
}

function scoreColor(score: number | null): string {
  if (score == null) return "text-white/50"
  const pct = score * 100
  if (pct >= 90) return "text-emerald-400"
  if (pct >= 50) return "text-[#f5a524]"
  return "text-[#f0093a]"
}

function deltaBadge(now: number, prev: number | undefined): string {
  if (prev === undefined) return ""
  const d = now - prev
  if (d === 0) return ""
  const color = d < 0 ? "text-emerald-400" : "text-[#ff688d]"
  const arrow = d < 0 ? "↓" : "↑"
  return ` <span class="${color}">${arrow}${Math.abs(d)}</span>`
}

// ---------- main component ----------

export function ViewSeo() {
  const [token, setToken] = useState("")
  const [authed, setAuthed] = useState<boolean | null>(null)
  const [notConfigured, setNotConfigured] = useState(false)

  const [scanning, setScanning] = useState(false)
  const [lastScan, setLastScan] = useState<ScanResponse | null>(null)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [scanHistory, setScanHistory] = useState<Scan[] | null>(null)
  const [storeUnavailable, setStoreUnavailable] = useState<string | null>(null)

  const [psi, setPsi] = useState<PsiData | null>(null)
  const [psiUrl, setPsiUrl] = useState("")
  const [psiStrategy, setPsiStrategy] = useState<"mobile" | "desktop">("mobile")
  const [psiBusy, setPsiBusy] = useState(false)

  const [gscState, setGscState] = useState<GscStateInfo | null>(null)
  const [gscSnapshot, setGscSnapshot] = useState<GscSnapshot | null>(null)
  const [gscBusy, setGscBusy] = useState(false)

  const [severityFilter, setSeverityFilter] = useState<Severity | "all">("all")
  const issuesRef = useRef<HTMLDivElement>(null)

  const auth = useCallback(
    (t: string) => ({ Authorization: `Bearer ${t}` }),
    []
  )

  useEffect(() => {
    const saved = sessionStorage.getItem(TOKEN_KEY)
    if (saved) {
      setToken(saved)
      setAuthed(true)
    }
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

  const loadHistory = useCallback(async (t: string) => {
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
  }, [])

  const loadGsc = useCallback(
    async (t: string) => {
      setGscBusy(true)
      try {
        const res = await fetch("/api/admin/seo/gsc", { headers: auth(t) })
        if (res.status === 401) return handle401()
        const data = (await res.json()) as { state: GscStateInfo; snapshot?: GscSnapshot }
        setGscState(data.state)
        setGscSnapshot(data.snapshot ?? null)
      } catch {
        setGscState({ status: "error", reason: "network error" })
      } finally {
        setGscBusy(false)
      }
    },
    []
  )

  const handle401 = () => {
    sessionStorage.removeItem(TOKEN_KEY)
    setAuthed(false)
    toast.error("Invalid admin token")
  }

  // initial loads once authed
  useEffect(() => {
    if (!authed || !token) return
    void loadHistory(token)
    void loadGsc(token)
    // deep-link from scan panel
    const params = new URLSearchParams(window.location.hash.split("?")[1] ?? "")
    if (params.get("gsc")) return
  }, [authed, token])

  const runAudit = async () => {
    setScanning(true)
    setSeverityFilter("all")
    try {
      const res = await fetch("/api/admin/seo/scan", { method: "POST", headers: auth(token) })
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
      const data = (await res.json()) as ScanResponse
      setLastScan(data)
      setPersisted(data.persisted)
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

  const connectGsc = async () => {
    try {
      const res = await fetch("/api/admin/seo/gsc", { method: "POST", headers: auth(token) })
      if (res.status === 401) return handle401()
      if (!res.ok) {
        toast.error("Google OAuth is not configured on this deployment")
        return
      }
      const data = (await res.json()) as { authUrl: string }
      window.location.href = data.authUrl
    } catch {
      toast.error("Could not start Google connection")
    }
  }

  const disconnectGsc = async () => {
    setGscBusy(true)
    try {
      const res = await fetch("/api/admin/seo/gsc", { method: "DELETE", headers: auth(token) })
      if (res.status === 401) return handle401()
      toast.success("Disconnected from Google Search Console")
      setGscSnapshot(null)
      void loadGsc(token)
    } finally {
      setGscBusy(false)
    }
  }

  const refreshData = async () => {
    await Promise.all([loadHistory(token), loadGsc(token)])
    toast.success("Data refreshed from sources")
  }

  const exportCsv = () => {
    const issues = lastScan?.result.issues ?? []
    if (issues.length === 0) {
      toast.error("Nothing to export yet — run an audit first")
      return
    }
    const esc = (s: string) => `"${(s ?? "").replace(/"/g, '""')}"`
    const rows = [
      ["severity", "category", "check", "url", "detail", "fix"].join(","),
      ...issues.map((i) => [i.severity, i.category, i.check, i.url, i.detail, i.fix].map(esc).join(",")),
    ]
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8" })
    const a = document.createElement("a")
    a.href = URL.createObjectURL(blob)
    a.download = `streamplay-seo-issues-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
    toast.success(`Exported ${issues.length} issues to CSV`)
  }

  const prevScan = scanHistory?.[1]
  const counts = lastScan?.result.counts ?? { high: 0, medium: 0, low: 0 }
  const prevCounts = prevScan?.counts
  const issues = (lastScan?.result.issues ?? []).filter((i) => severityFilter === "all" || i.severity === severityFilter)
  const lastScanTime = lastScan?.result.finishedAt ?? lastScan?.result.startedAt

  // ---- login gate (same pattern as the streams panel) ----
  if (!authed) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-md flex-col justify-center px-5 pb-10 pt-24">
        <div className="rounded-2xl glass p-6">
          <div className="mb-4 flex items-center gap-2 text-white">
            <Gauge className="h-5 w-5 text-[#ff567a]" />
            <h1 className="text-lg font-bold">SEO audit panel</h1>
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
                <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[11px]">ADMIN_TOKEN</code>) to run
                SEO audits. Same token as the stream admin panel.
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
      {/* header */}
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Gauge className="h-6 w-6 text-[#ff567a]" /> SEO Audit
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Self-origin technical crawl · PageSpeed Insights · Search Console — real data only, never estimated.
          </p>
        </div>
        <Button variant="ghost" onClick={() => navigate("#/admin/streams")} className="rounded-full text-white/70 hover:text-white">
          <ArrowLeft className="mr-1 h-4 w-4" /> Stream admin
        </Button>
      </div>

      {/* action bar */}
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <Button onClick={runAudit} disabled={scanning} className="rounded-full bg-[#f0093a] px-5 hover:bg-[#d30734] disabled:opacity-50">
          {scanning ? <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> : <Play className="mr-2 h-4 w-4" />}
          {scanning ? "Crawling…" : "Run Audit"}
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
        <span className="ml-auto text-[11px] text-white/40">
          {scanning ? "Scan in progress — usually 10–30 s for small sites" : `Last scanned: ${fmtTime(lastScanTime)}`}
        </span>
      </div>

      {storeUnavailable && (
        <Note tone="warn" icon={<Info className="h-4 w-4 flex-none" />}>
          Scan storage unavailable: {storeUnavailable}. Audits still run and display, but history/comparison is disabled. Run{" "}
          <code className="font-mono text-[11px]">supabase/schema-seo.sql</code> in the Supabase SQL Editor to enable
          storage.
        </Note>
      )}
      {lastScan && persisted === false && (
        <Note tone="warn" icon={<Info className="h-4 w-4 flex-none" />}>
          {lastScan.persistenceHint ?? "This scan was not persisted."}
        </Note>
      )}

      {/* summary cards */}
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard
          label="Pages audited"
          value={lastScan ? String(lastScan.result.pages.length) : "—"}
          sub={lastScan ? (lastScan.result.truncated ? "page limit reached — rescan to continue" : "full crawl") : "run an audit"}
        />
        <StatCard
          label="High severity"
          value={lastScan ? String(counts.high) : "—"}
          sub={deltaBadge(counts.high, prevCounts?.high) ? "" : prevCounts ? cmpText(counts.high, prevCounts.high) : undefined}
          tone={counts.high > 0 ? "bad" : lastScan ? "good" : "neutral"}
        />
        <StatCard
          label="Medium severity"
          value={lastScan ? String(counts.medium) : "—"}
          sub={prevCounts ? cmpText(counts.medium, prevCounts.medium) : undefined}
          tone={counts.medium > 0 ? "warn" : lastScan ? "good" : "neutral"}
        />
        <StatCard
          label="Low severity"
          value={lastScan ? String(counts.low) : "—"}
          sub={prevCounts ? cmpText(counts.low, prevCounts.low) : undefined}
          tone="neutral"
        />
      </div>

      {/* site config row */}
      {lastScan && (
        <div className="mb-6 grid gap-3 md:grid-cols-2">
          <Card>
            <CardTitle icon={<Search className="h-4 w-4" />} label="robots.txt" source="self-origin crawl" time={lastScanTime} />
            <div className="text-[13px] text-white/80">
              {lastScan.result.robots.found ? (
                <p className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 flex-none text-emerald-400" />
                  <span>
                    Found. Sitemap directives:{" "}
                    {lastScan.result.robots.sitemapDirectives.length > 0 ? (
                      lastScan.result.robots.sitemapDirectives.map((s) => (
                        <span key={s} className="mr-1 break-all font-mono text-[11px] text-[#8ab4f8]">
                          {s}
                        </span>
                      ))
                    ) : (
                      <span className="text-[#f7bd63]">none — add a "Sitemap:" line</span>
                    )}
                  </span>
                </p>
              ) : (
                <p className="flex items-start gap-2">
                  <CircleAlert className="mt-0.5 h-4 w-4 flex-none text-[#ff688d]" /> robots.txt could not be fetched.
                </p>
              )}
            </div>
          </Card>
          <Card>
            <CardTitle icon={<ListChecks className="h-4 w-4" />} label="sitemap.xml" source="self-origin crawl" time={lastScanTime} />
            <div className="text-[13px] text-white/80">
              {lastScan.result.sitemap.found ? (
                <p className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 flex-none text-emerald-400" /> Found with{" "}
                  {lastScan.result.sitemap.urlCount} URL(s).
                </p>
              ) : (
                <p className="flex items-start gap-2">
                  <CircleAlert className="mt-0.5 h-4 w-4 flex-none text-[#ff688d]" /> Missing — the audit lists this as
                  a high-severity issue with a suggested fix.
                </p>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* issues */}
      <div ref={issuesRef} className="mb-6 scroll-mt-24">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">Issues ({issues.length})</h2>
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

        {!lastScan ? (
          <Card>
            <p className="py-6 text-center text-sm text-white/50">
              No audit yet — press <span className="font-semibold text-white/80">Run Audit</span> to crawl this site
              and collect real issues.
            </p>
          </Card>
        ) : issues.length === 0 ? (
          <Card>
            <p className="flex items-center justify-center gap-2 py-6 text-sm text-emerald-400">
              <CheckCircle2 className="h-5 w-5" /> No {severityFilter === "all" ? "" : severityFilter + " "}issues in
              the latest scan.
            </p>
          </Card>
        ) : (
          <div className="space-y-2">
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
                  <th className="px-4 py-2.5 font-medium">Pages</th>
                  <th className="px-4 py-2.5 font-medium">High</th>
                  <th className="px-4 py-2.5 font-medium">Medium</th>
                  <th className="px-4 py-2.5 font-medium">Low</th>
                  <th className="px-4 py-2.5 font-medium">Duration</th>
                </tr>
              </thead>
              <tbody>
                {scanHistory.map((s, idx) => (
                  <tr key={s.id} className="border-b border-white/5 last:border-0">
                    <td className="px-4 py-2.5 text-white/80">{fmtTime(s.started_at)}</td>
                    <td className="px-4 py-2.5">{s.pages_crawled}{s.truncated ? "+" : ""}</td>
                    <td className="px-4 py-2.5">{cmpCell(s.counts?.high, idx > 0 ? scanHistory[idx - 1]?.counts?.high : undefined)}</td>
                    <td className="px-4 py-2.5">{cmpCell(s.counts?.medium, idx > 0 ? scanHistory[idx - 1]?.counts?.medium : undefined)}</td>
                    <td className="px-4 py-2.5">{cmpCell(s.counts?.low, idx > 0 ? scanHistory[idx - 1]?.counts?.low : undefined)}</td>
                    <td className="px-4 py-2.5 text-white/60">{(s.duration_ms / 1000).toFixed(1)}s</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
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

          {psiBusy && <p className="py-4 text-center text-sm text-white/50">Running Lighthouse on Google's servers…</p>}
          {!psiBusy && !psi && <p className="py-4 text-center text-sm text-white/50">Pick a page and run an analysis — results include all four Lighthouse scores, Core Web Vitals (when field data exists) and top recommendations.</p>}
          {!psiBusy && psi && !psi.available && (
            <Note tone="warn" icon={<AlertTriangle className="h-4 w-4 flex-none" />}>
              PageSpeed unavailable: {psi.reason}
            </Note>
          )}
          {!psiBusy && psi?.available && (
            <div>
              <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
                {(psi.lab ?? []).map((c) => (
                  <div key={c.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-center">
                    <div className={cn("text-3xl font-bold", scoreColor(c.score))}>
                      {c.score == null ? "—" : Math.round(c.score * 100)}
                    </div>
                    <div className="mt-1 text-[11px] text-white/50">{c.label}</div>
                  </div>
                ))}
              </div>
              <div className="mb-4 rounded-xl border border-white/10 bg-white/[0.03] p-3">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-white/50">
                  Core Web Vitals — real-user field data (CrUX)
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
                    No real-user (CrUX) field data exists for this URL yet — Google hasn't collected enough traffic
                    for it. Lab metrics above still apply.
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

      {/* search console */}
      <div className="mb-6">
        <div className="mb-1 flex items-center justify-between">
          <h2 className="text-lg font-bold">Google Search Console</h2>
          {gscState?.status === "connected" && (
            <Button onClick={disconnectGsc} disabled={gscBusy} variant="ghost" className="text-[11px] text-white/50 hover:text-white">
              Disconnect
            </Button>
          )}
        </div>
        <p className="mb-3 text-[11px] text-white/40">
          Source: Google Search Console API v3 · OAuth read-only · {gscSnapshot ? fmtTime(gscSnapshot.fetchedAt) : "not loaded"}
        </p>

        <Card>
          {gscBusy && !gscSnapshot && <p className="py-4 text-center text-sm text-white/50">Contacting Google…</p>}

          {!gscBusy && gscState?.status === "not_configured" && (
            <div className="space-y-3 text-[13px] leading-relaxed text-white/70">
              <p className="flex items-start gap-2">
                <Info className="mt-0.5 h-4 w-4 flex-none text-[#8ab4f8]" />
                Search Console is not connected. This is an optional module — the crawler and PageSpeed panels work
                without it.
              </p>
              <p>
                {gscState.setupHint ?? "Set GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET in Vercel, enable the Search Console API in Google Cloud, then redeploy."}
              </p>
              <p className="text-white/50">
                Your site must also be a verified Search Console property (search.google.com/search-console).
              </p>
            </div>
          )}

          {!gscBusy && gscState?.status === "not_connected" && (
            <div className="space-y-3 text-[13px] leading-relaxed text-white/70">
              <p>OAuth is configured but not connected yet. Click below, sign in with the Google account that owns the Search Console property, and grant read-only access.</p>
              <Button onClick={connectGsc} className="rounded-full bg-[#f0093a] px-5 hover:bg-[#d30734]">
                <ExternalLink className="mr-2 h-4 w-4" /> Connect Google Search Console
              </Button>
            </div>
          )}

          {!gscBusy && gscState?.status === "error" && (
            <Note tone="warn" icon={<AlertTriangle className="h-4 w-4 flex-none" />}>
              Search Console error: {gscState.reason}
            </Note>
          )}

          {!gscBusy && gscState?.status === "connected" && gscSnapshot && (
            <div className="space-y-4">
              <p className="text-[12px] text-white/50">
                Property: <span className="font-mono text-white/80">{gscSnapshot.property}</span> ({gscSnapshot.propertyKind}) · permission: {gscSnapshot.permissionLevel} · last {gscSnapshot.rangeDays} days
              </p>

              {gscSnapshot.totals ? (
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                  <StatCard label="Clicks" value={gscSnapshot.totals.clicks.toLocaleString()} />
                  <StatCard label="Impressions" value={gscSnapshot.totals.impressions.toLocaleString()} />
                  <StatCard label="CTR" value={`${(gscSnapshot.totals.ctr * 100).toFixed(2)}%`} />
                  <StatCard label="Avg. position" value={gscSnapshot.totals.position.toFixed(1)} />
                </div>
              ) : (
                <Note tone="info" icon={<Info className="h-4 w-4 flex-none" />}>
                  {gscSnapshot.zeroNote ?? "No search-analytics rows returned by Google for this period."}
                </Note>
              )}

              {gscSnapshot.topQueries.length > 0 && (
                <div>
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-white/50">Top queries (real clicks)</p>
                  <GscTable rows={gscSnapshot.topQueries} keyLabel="Query" />
                </div>
              )}
              {gscSnapshot.topPages.length > 0 && (
                <div>
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-white/50">Top pages</p>
                  <GscTable rows={gscSnapshot.topPages} keyLabel="Page" />
                </div>
              )}

              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-white/50">Sitemaps known to Google</p>
                {gscSnapshot.sitemaps.length > 0 ? (
                  <ul className="space-y-1 text-[12px]">
                    {gscSnapshot.sitemaps.map((s) => (
                      <li key={s.path} className="flex flex-wrap items-center gap-2">
                        <span className="break-all font-mono text-white/80">{s.path}</span>
                        {s.isPending && <span className="rounded-full bg-[#f5a5241f] px-2 py-0.5 text-[10px] text-[#f7bd63]">pending</span>}
                        {s.errors > 0 && <span className="rounded-full bg-[#f0093a1f] px-2 py-0.5 text-[10px] text-[#ff688d]">{s.errors} errors</span>}
                        {s.lastSubmitted && <span className="text-white/40">submitted {fmtTime(s.lastSubmitted)}</span>}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[12px] text-white/60">
                    Google has no sitemap on record for this property — submit one in Search Console (or after adding a
                    sitemap.xml to the site).
                  </p>
                )}
              </div>

              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-white/50">Homepage indexing (URL Inspection)</p>
                {gscSnapshot.homepageInspection ? (
                  <ul className="space-y-1 text-[12px] text-white/75">
                    <li>Verdict: <span className="font-mono">{gscSnapshot.homepageInspection.verdict ?? "—"}</span></li>
                    <li>Coverage: <span className="font-mono">{gscSnapshot.homepageInspection.coverageState ?? "—"}</span></li>
                    <li>Indexing state: <span className="font-mono">{gscSnapshot.homepageInspection.indexingState ?? "—"}</span></li>
                    <li>robots.txt: <span className="font-mono">{gscSnapshot.homepageInspection.robotsTxtState ?? "—"}</span></li>
                    <li>Google-selected canonical: <span className="break-all font-mono">{gscSnapshot.homepageInspection.canonicalUrl ?? "—"}</span></li>
                  </ul>
                ) : (
                  <p className="text-[12px] text-white/60">{gscSnapshot.inspectionNote ?? "No inspection data."}</p>
                )}
              </div>

              {gscSnapshot.inspectionNote && <p className="text-[11px] text-white/40">Notes: {gscSnapshot.inspectionNote}</p>}
            </div>
          )}

          {!gscBusy && !gscState && <p className="py-4 text-center text-sm text-white/50">Loading connection state…</p>}
        </Card>
      </div>

      {/* page table from latest scan */}
      {lastScan && lastScan.result.pages.length > 0 && (
        <div>
          <h2 className="mb-3 text-lg font-bold">Crawled pages</h2>
          <Card className="overflow-x-auto p-0">
            <table className="w-full text-left text-[12px]">
              <thead>
                <tr className="border-b border-white/10 text-white/50">
                  <th className="px-4 py-2.5 font-medium">URL</th>
                  <th className="px-4 py-2.5 font-medium">HTTP</th>
                  <th className="px-4 py-2.5 font-medium">Title len</th>
                  <th className="px-4 py-2.5 font-medium">Desc len</th>
                  <th className="px-4 py-2.5 font-medium">H1</th>
                  <th className="px-4 py-2.5 font-medium">Canonical</th>
                  <th className="px-4 py-2.5 font-medium">Indexable</th>
                  <th className="px-4 py-2.5 font-medium">Load</th>
                </tr>
              </thead>
              <tbody>
                {lastScan.result.pages.map((p) => (
                  <tr key={p.url} className="border-b border-white/5 last:border-0">
                    <td className="max-w-[280px] truncate px-4 py-2.5 font-mono text-[11px] text-white/80" title={p.url}>{p.url}</td>
                    <td className={cn("px-4 py-2.5", p.status === 200 ? "text-emerald-400" : "text-[#ff688d]")}>{p.status}</td>
                    <td className={cn("px-4 py-2.5", p.titleLen === 0 ? "text-[#ff688d]" : p.titleLen > 60 ? "text-[#f7bd63]" : "")}>{p.title_len || 0}</td>
                    <td className={cn("px-4 py-2.5", p.descriptionLen === 0 ? "text-[#f7bd63]" : p.descriptionLen > 160 ? "text-[#f7bd63]" : "")}>{p.description_len || 0}</td>
                    <td className={cn("px-4 py-2.5", p.h1Count !== 1 ? "text-[#f7bd63]" : "")}>{p.h1_count}</td>
                    <td className="px-4 py-2.5">{p.canonical_self ? <span className="text-emerald-400">self</span> : p.canonical ? <span className="text-[#f7bd63]">other</span> : <span className="text-white/40">none</span>}</td>
                    <td className="px-4 py-2.5">{p.indexable ? <span className="text-emerald-400">yes</span> : <span className="text-[#ff688d]">noindex</span>}</td>
                    <td className="px-4 py-2.5 text-white/60">{p.load_ms}ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      )}
    </div>
  )
}

// ---------- presentational helpers ----------

function cmpText(now: number, prev?: number): string | undefined {
  if (prev === undefined || now === prev) return undefined
  return now < prev ? `improved from ${prev}` : `up from ${prev}`
}

function cmpCell(now: number | undefined, prev: number | undefined): string {
  const v = now ?? 0
  if (prev === undefined || prev === v) return String(v)
  return `${v} ${v < prev ? "↓" : "↑"}`
}

function StatCard({
  label,
  value,
  sub,
  tone = "neutral",
}: {
  label: string
  value: string
  sub?: string
  tone?: "neutral" | "good" | "warn" | "bad"
}) {
  const toneColor =
    tone === "bad" ? "text-[#ff688d]" : tone === "warn" ? "text-[#f7bd63]" : tone === "good" ? "text-emerald-400" : "text-white"
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
      <div className={cn("text-2xl font-bold", toneColor)}>{value}</div>
      <div className="mt-0.5 text-[11px] text-white/50">{label}</div>
      {sub ? <div className="mt-1 text-[10px] text-white/35" dangerouslySetInnerHTML={{ __html: sub }} /> : null}
    </div>
  )
}

function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("rounded-2xl border border-white/10 bg-white/[0.03] p-4", className)}>{children}</div>
}

function CardTitle({ icon, label, source, time }: { icon: React.ReactNode; label: string; source?: string; time?: string }) {
  return (
    <div className="mb-2 flex items-center justify-between gap-2">
      <p className="flex items-center gap-2 text-[13px] font-semibold text-white/85">
        {icon}
        {label}
      </p>
      {source && (
        <span className="text-right text-[10px] leading-tight text-white/35">
          {source}
          {time ? ` · ${fmtTime(time)}` : ""}
        </span>
      )}
    </div>
  )
}

function Note({
  tone,
  icon,
  children,
}: {
  tone: "info" | "warn"
  icon: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div
      className={cn(
        "mb-4 flex items-start gap-2 rounded-xl border p-3 text-[12px] leading-relaxed",
        tone === "warn" ? "border-[#f5a524]/25 bg-[#f5a524]/10 text-[#f7d9a3]" : "border-white/10 bg-white/5 text-white/70"
      )}
    >
      <span className="mt-0.5 flex-none">{icon}</span>
      <div>{children}</div>
    </div>
  )
}

function IssueRow({ issue }: { issue: Issue }) {
  const [open, setOpen] = useState(false)
  const sev = SEV_STYLE[issue.severity] ?? SEV_STYLE.low
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03]">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-3 p-3 text-left" aria-expanded={open}>
        <span className={cn("h-2 w-2 flex-none rounded-full", sev.dot)} aria-hidden />
        <span className={cn("flex-none rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase", sev.chip)}>{sev.label}</span>
        <span className="min-w-0 flex-1 truncate text-[13px] text-white/85">
          <span className="font-semibold">{issue.check}</span>
          <span className="ml-2 text-white/45">{issue.url}</span>
        </span>
        <span className="flex-none text-[10px] text-white/35">{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <div className="space-y-2 border-t border-white/10 px-4 py-3 text-[12px] leading-relaxed">
          <p className="text-white/65">
            <span className="text-white/40">Detail:</span> {issue.detail}
          </p>
          <p className="text-white/65">
            <span className="text-white/40">Suggested fix (needs your approval to apply):</span> {issue.fix}
          </p>
          <p className="text-white/35">
            Category: {issue.category} · source: self-origin crawl
          </p>
        </div>
      )}
    </div>
  )
}

function GscTable({
  rows,
  keyLabel,
}: {
  rows: { keys: string[]; clicks: number; impressions: number; ctr: number; position: number }[]
  keyLabel: string
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-white/10">
      <table className="w-full text-left text-[12px]">
        <thead>
          <tr className="border-b border-white/10 text-white/50">
            <th className="px-3 py-2 font-medium">{keyLabel}</th>
            <th className="px-3 py-2 font-medium">Clicks</th>
            <th className="px-3 py-2 font-medium">Impr.</th>
            <th className="px-3 py-2 font-medium">CTR</th>
            <th className="px-3 py-2 font-medium">Pos.</th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 10).map((r, i) => (
            <tr key={i} className="border-b border-white/5 last:border-0">
              <td className="max-w-[260px] truncate px-3 py-2 text-white/80">{r.keys[0]}</td>
              <td className="px-3 py-2">{r.clicks}</td>
              <td className="px-3 py-2">{r.impressions}</td>
              <td className="px-3 py-2">{(r.ctr * 100).toFixed(1)}%</td>
              <td className="px-3 py-2 text-white/60">{r.position.toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
