"use client"

/**
 * Search Console tab (spec Parts 5–7 & 10): REAL connection status, REAL
 * property discovery (URL-prefix and Domain), manual report builder with the
 * full criteria surface, batch URL inspection with a resumable client-side
 * queue, sitemap list/submit, and Google site-verification file management.
 * Every state distinguishes: not configured / not connected / error / zero.
 */

import { useCallback, useEffect, useState } from "react"
import { AlertTriangle, CheckCircle2, Download, ExternalLink, Info, Link2, Play, RefreshCw, Search, Unlink } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { Card, CardTitle, GscTable, Note, fmtTime } from "./shared"
import { adminFetch, type AdminRole } from "@/lib/auth/admin-client"

interface GscStateInfo {
  status: "not_configured" | "not_connected" | "error" | "connected"
  reason?: string
}
interface SiteEntry {
  siteUrl: string
  permissionLevel: string
  kind: "sc-domain" | "url"
}
interface Report {
  property: string
  startDate: string
  endDate: string
  compared: boolean
  searchType: string
  dimensions: string[]
  rows: { keys: string[]; clicks: number; impressions: number; ctr: number; position: number }[]
  totals: { clicks: number; impressions: number; ctr: number; position: number } | null
  totalsBasis: string | null
  compareTotals: { clicks: number; impressions: number; ctr: number; position: number } | null
  rowCount: number
  startRow: number
  fetchedAt: string
  notes: string[]
}
interface Inspection {
  url: string
  ok: boolean
  reason?: string
  result?: {
    indexStatusResult?: {
      verdict: string | null
      coverageState: string | null
      robotsTxtState: string | null
      indexingState: string | null
      canonicalUrl: string | null
      userCanonical: string | null
      sitemap: string[] | null
      crawledAs: string | null
    } | null
  }
}
interface SitemapRow {
  path: string
  lastSubmitted: string | null
  isPending: boolean
  errors: number
  warnings: number
}


function isoDaysAgo(n: number): string {
  return new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10)
}

export function GscPanel({ role }: { role: AdminRole | null }) {
  const isSuperAdmin = role === "super_admin"
  const [state, setState] = useState<GscStateInfo | null>(null)
  const [setupHint, setSetupHint] = useState<string | null>(null)
  const [sites, setSites] = useState<SiteEntry[] | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // report criteria
  const [startDate, setStartDate] = useState(isoDaysAgo(28))
  const [endDate, setEndDate] = useState(isoDaysAgo(1))
  const [compare, setCompare] = useState(false)
  const [compareStart, setCompareStart] = useState(isoDaysAgo(56))
  const [compareEnd, setCompareEnd] = useState(isoDaysAgo(29))
  const [searchType, setSearchType] = useState("web")
  const [dims, setDims] = useState<string[]>(["query"])
  const [pageFilter, setPageFilter] = useState("")
  const [queryFilter, setQueryFilter] = useState("")
  const [country, setCountry] = useState("")
  const [device, setDevice] = useState("")
  const [rowLimit, setRowLimit] = useState(100)
  const [startRow, setStartRow] = useState(0)
  const [report, setReport] = useState<{ source: string; retrievedAt: string; quotaNote: string; report: Report } | null>(null)
  const [reportBusy, setReportBusy] = useState(false)

  // inspection
  const [inspectInput, setInspectInput] = useState("")
  const [inspections, setInspections] = useState<Inspection[]>([])
  const [inspectBusy, setInspectBusy] = useState(false)
  const [queue, setQueue] = useState<string[]>([])
  const [doneCount, setDoneCount] = useState(0)

  // sitemaps
  const [sitemaps, setSitemaps] = useState<SitemapRow[] | null>(null)
  const [sitemapBusy, setSitemapBusy] = useState(false)

  // verification token
  const [verifyFile, setVerifyFile] = useState("")
  const [savedVerify, setSavedVerify] = useState<string | null>(null)

  const loadState = useCallback(async () => {
    setBusy(true)
    try {
      const res = await adminFetch("/api/admin/seo/gsc", {})
      if (res.status === 401) return
      const data = (await res.json()) as { state: GscStateInfo; setupHint?: string; selectedProperty?: string }
      setState(data.state)
      setSetupHint(data.setupHint ?? null)
      setSelected(data.selectedProperty ?? null)
      if (data.state?.status === "connected") {
        const pres = await adminFetch("/api/admin/seo/gsc/properties", {})
        if (pres.ok) {
          const pdata = (await pres.json()) as { sites?: SiteEntry[] }
          setSites(pdata.sites ?? [])
        }
      }
    } catch {
      setState({ status: "error", reason: "network error" })
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    queueMicrotask(() => {
      if (!cancelled) void loadState()
    })
    return () => {
      cancelled = true
    }
  }, [loadState])

  const connect = async (fullAccess = false) => {
    try {
      const res = await adminFetch("/api/admin/seo/gsc", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ fullAccess }),
      })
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

  const disconnect = async () => {
    setBusy(true)
    try {
      await adminFetch("/api/admin/seo/gsc", { method: "DELETE" })
      toast.success("Disconnected")
      setSites(null)
      void loadState()
    } finally {
      setBusy(false)
    }
  }

  const selectProperty = async (siteUrl: string) => {
    const res = await adminFetch("/api/admin/seo/gsc", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ property: siteUrl }),
    })
    const json = (await res.json()) as { ok?: boolean; error?: string }
    if (json.ok) {
      setSelected(siteUrl)
      toast.success(`Property selected: ${siteUrl}`)
    } else {
      toast.error(json.error ?? "Could not select property")
    }
  }

  const runReport = async (nextStartRow = 0) => {
    setReportBusy(true)
    try {
      const res = await adminFetch("/api/admin/seo/gsc/report", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          property: selected ?? "",
          startDate,
          endDate,
          dimensions: dims,
          searchType,
          rowLimit,
          startRow: nextStartRow,
          pageFilter: pageFilter || undefined,
          queryFilter: queryFilter || undefined,
          country: country || undefined,
          device: device || undefined,
          compareStartDate: compare ? compareStart : undefined,
          compareEndDate: compare ? compareEnd : undefined,
        }),
      })
      const json = (await res.json()) as { report?: Report; state?: { status: string; reason?: string }; errors?: string[]; error?: string }
      if (!res.ok || !json.report) {
        toast.error(json.errors?.length ? json.errors.join(" · ") : json.state?.reason ?? json.error ?? "Report failed")
        return
      }
      setReport({ source: "Google Search Console API v3 — searchAnalytics/query", retrievedAt: new Date().toISOString(), quotaNote: "Rows reflect what Google returns for these criteria — not 'all searches'. Data has a 2–3 day delay.", report: json.report })
      setStartRow(json.report.startRow)
    } catch {
      toast.error("Report request failed")
    } finally {
      setReportBusy(false)
    }
  }

  const runInspectionBatch = async (urls: string[]) => {
    if (urls.length === 0) return
    setInspectBusy(true)
    try {
      const res = await adminFetch("/api/admin/seo/gsc/inspect", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ urls }),
      })
      const json = (await res.json()) as { results?: Inspection[]; state?: { reason?: string }; error?: string }
      if (!res.ok || !json.results) {
        toast.error(json.state?.reason ?? json.error ?? "Inspection failed")
        return
      }
      setInspections((prev) => [...json.results!, ...prev])
      setDoneCount((d) => d + json.results!.length)
      const remaining = queue.slice(json.results.length)
      setQueue(remaining)
      if (remaining.length > 0) toast.info(`${json.results.length} inspected — ${remaining.length} left in queue`)
      else toast.success("Inspection queue complete")
    } catch {
      toast.error("Inspection request failed")
    } finally {
      setInspectBusy(false)
    }
  }

  const enqueueInspections = () => {
    const urls = inspectInput
      .split(/\s+/)
      .map((u) => u.trim())
      .filter((u) => /^https?:\/\//i.test(u))
    if (urls.length === 0) {
      toast.error("Paste at least one absolute URL")
      return
    }
    setQueue(urls)
    setDoneCount(0)
    void runInspectionBatch(urls.slice(0, 10))
  }

  const loadSitemaps = async () => {
    setSitemapBusy(true)
    try {
      const res = await adminFetch(`/api/admin/seo/gsc/sitemaps${selected ? `?property=${encodeURIComponent(selected)}` : ""}`, {})
      const json = (await res.json()) as { sitemaps?: SitemapRow[]; error?: string }
      if (!res.ok) {
        toast.error(json.error ?? "Could not list sitemaps")
        setSitemaps(null)
        return
      }
      setSitemaps(json.sitemaps ?? [])
    } catch {
      toast.error("Sitemap list request failed")
    } finally {
      setSitemapBusy(false)
    }
  }

  const submitSitemap = async (feedpath: string) => {
    setSitemapBusy(true)
    try {
      const res = await adminFetch("/api/admin/seo/gsc/sitemaps", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ property: selected, feedpath }),
      })
      const json = (await res.json()) as { ok?: boolean; error?: string }
      if (json.ok) toast.success("Sitemap submitted to Google")
      else toast.error(json.error ?? "Submission failed")
    } catch {
      toast.error("Submission request failed")
    } finally {
      setSitemapBusy(false)
    }
  }

  const saveVerifyToken = async () => {
    const file = verifyFile.trim()
    const res = await adminFetch("/api/admin/seo/google-verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ file }),
    })
    const json = (await res.json()) as { ok?: boolean; url?: string; error?: string; note?: string }
    if (json.ok) {
      setSavedVerify(file)
      toast.success(`Serving ${json.url}`)
      if (json.note) toast.info(json.note)
    } else {
      toast.error(json.error ?? "Could not save token")
    }
  }

  const exportCsv = () => {
    if (!report) return
    const rows = report.report.rows
    if (rows.length === 0) {
      toast.error("Nothing to export — run a report first")
      return
    }
    const esc = (s: unknown) => `"${String(s ?? "").replace(/"/g, '""')}"`
    const dimHeader = report.report.dimensions.join(",")
    const lines = [
      [`property`, `startDate`, `endDate`, `searchType`, dimHeader, "clicks", "impressions", "ctr", "position"].join(","),
      ...rows.map((r) =>
        [esc(report.report.property), report.report.startDate, report.report.endDate, report.report.searchType, ...r.keys.map(esc), r.clicks, r.impressions, r.ctr, r.position].join(",")
      ),
    ]
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" })
    const a = document.createElement("a")
    a.href = URL.createObjectURL(blob)
    a.download = `gsc-report-${report.report.startDate}_${report.report.endDate}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
    toast.success("Report exported (real Google rows, no credentials)")
  }

  const connected = state?.status === "connected"

  return (
    <div>
      {/* connection */}
      <Card className="mb-4">
        <CardTitle icon={<Link2 className="h-4 w-4" />} label="Connection" source="Google OAuth / service account" time={null} />
        {busy && !state && <p className="py-3 text-center text-[13px] text-white/50">Contacting Google…</p>}
        {state?.status === "not_configured" && (
          <div className="space-y-2 text-[13px] leading-relaxed text-white/70">
            <p className="flex items-start gap-2"><Info className="mt-0.5 h-4 w-4 flex-none text-[#8ab4f8]" /> Not configured — no Google credential is set on this deployment.</p>
            <p className="text-white/55">{setupHint ?? "Set GOOGLE_SERVICE_ACCOUNT_JSON in Vercel (raw GCP service-account JSON key) — or connect via OAuth below — then redeploy."}</p>
          </div>
        )}
        {state?.status === "not_connected" && (
          <div className="space-y-3 text-[13px] text-white/70">
            <p>OAuth configured but not connected. Grant read-only Search Console access with the Google account that owns the property.</p>
            {isSuperAdmin ? (
              <Button onClick={() => connect(false)} className="rounded-full bg-[#f0093a] px-5 hover:bg-[#d30734]">
                <ExternalLink className="mr-2 h-4 w-4" /> Connect Google Search Console
              </Button>
            ) : (
              <p className="text-amber-300/90">Connecting manages Google credentials — restricted to the Super Admin account.</p>
            )}
          </div>
        )}
        {state?.status === "error" && (
          <Note tone="warn" icon={<AlertTriangle className="h-4 w-4 flex-none" />}>Search Console error: {state.reason}</Note>
        )}
        {connected && (
          <div className="space-y-3">
            <p className="flex items-center gap-2 text-[13px] text-emerald-400">
              <CheckCircle2 className="h-4 w-4" /> Connected — read-only webmasters scope
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={loadState} disabled={busy} variant="outline" className="h-8 rounded-full border-white/15 bg-white/5 text-[12px]">
                <RefreshCw className={cn("mr-1.5 h-3.5 w-3.5", busy && "animate-spin")} /> Refresh connection
              </Button>
              <Button onClick={() => connect(true)} variant="outline" className="h-8 rounded-full border-white/15 bg-white/5 text-[12px]">
                Reconnect with write access (sitemap submission)
              </Button>
              <Button onClick={disconnect} disabled={busy || !isSuperAdmin} title={isSuperAdmin ? undefined : "Super Admin only"} variant="ghost" className="h-8 rounded-full text-[12px] text-white/50 hover:text-white disabled:opacity-40">
                <Unlink className="mr-1.5 h-3.5 w-3.5" /> Disconnect
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* properties */}
      {connected && (
        <Card className="mb-4">
          <CardTitle icon={<Search className="h-4 w-4" />} label="Authorized properties" source="GSC API /sites" time={new Date().toISOString()} />
          {sites === null && <p className="py-2 text-[13px] text-white/50">Loading properties…</p>}
          {sites?.length === 0 && (
            <Note tone="warn" icon={<AlertTriangle className="h-4 w-4 flex-none" />}>
              Google returned no properties for this credential. Add the credential&apos;s email as a user (Owner
              recommended) on the Search Console property, then refresh.
            </Note>
          )}
          {sites && sites.length > 0 && (
            <div className="space-y-1.5">
              {sites.map((s) => (
                <label key={s.siteUrl} className="flex cursor-pointer items-center gap-3 rounded-lg border border-white/10 bg-white/[0.02] p-2.5 text-[12px]">
                  <input type="radio" name="gsc-property" checked={selected === s.siteUrl} onChange={() => selectProperty(s.siteUrl)} />
                  <span className="min-w-0 flex-1 truncate font-mono text-white/80">{s.siteUrl}</span>
                  <span className="flex-none rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-white/60">{s.kind}</span>
                  <span className="flex-none text-[10px] text-white/40">{s.permissionLevel}</span>
                </label>
              ))}
              <p className="pt-1 text-[10px] text-white/35">
                The selected property is used for reports, inspections and sitemaps. It must cover
                https://stream.playbeatdigital.store — Domain properties cover every URL; URL-prefix properties must
                match exactly.
              </p>
            </div>
          )}
        </Card>
      )}

      {/* manual report */}
      {connected && (
        <Card className="mb-4">
          <CardTitle icon={<Play className="h-4 w-4" />} label="Search performance report (manual criteria)" source={report?.source} time={report?.retrievedAt ?? null} />
          <div className="mb-3 grid gap-2 text-[12px] md:grid-cols-4">
            <label className="block">
              <span className="mb-1 block text-[10px] text-white/50">Start date</span>
              <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="h-8 rounded-lg border-white/10 bg-white/5" />
            </label>
            <label className="block">
              <span className="mb-1 block text-[10px] text-white/50">End date</span>
              <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="h-8 rounded-lg border-white/10 bg-white/5" />
            </label>
            <label className="block">
              <span className="mb-1 block text-[10px] text-white/50">Search type</span>
              <select value={searchType} onChange={(e) => setSearchType(e.target.value)} className="h-8 w-full rounded-lg border border-white/10 bg-white/5 px-2 text-white/85">
                {["web", "image", "video", "news"].map((t) => <option key={t} value={t} className="bg-[#16181f]">{t}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[10px] text-white/50">Row limit / start row</span>
              <div className="flex gap-1">
                <Input type="number" min={1} max={1000} value={rowLimit} onChange={(e) => setRowLimit(Number(e.target.value))} className="h-8 rounded-lg border-white/10 bg-white/5" />
                <Input type="number" min={0} value={startRow} onChange={(e) => setStartRow(Number(e.target.value))} className="h-8 rounded-lg border-white/10 bg-white/5" />
              </div>
            </label>
          </div>
          <div className="mb-3 flex flex-wrap gap-2 text-[11px]">
            <span className="text-white/50">Group by:</span>
            {["page", "query", "date", "country", "device"].map((d) => (
              <button
                key={d}
                onClick={() => setDims((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : prev.length < 3 ? [...prev, d] : prev))}
                className={cn("rounded-full px-2.5 py-1", dims.includes(d) ? "bg-[#f0093a] text-white" : "bg-white/5 text-white/60 hover:bg-white/10")}
              >
                {d}
              </button>
            ))}
            <span className="ml-2 text-white/35">(max 3 — Google limit)</span>
          </div>
          <div className="mb-3 grid gap-2 text-[12px] md:grid-cols-4">
            <Input value={pageFilter} onChange={(e) => setPageFilter(e.target.value)} placeholder="Page filter (exact or *regex*)" className="h-8 rounded-lg border-white/10 bg-white/5" />
            <Input value={queryFilter} onChange={(e) => setQueryFilter(e.target.value)} placeholder="Query filter (regex)" className="h-8 rounded-lg border-white/10 bg-white/5" />
            <Input value={country} onChange={(e) => setCountry(e.target.value)} placeholder="Country (e.g. US)" className="h-8 rounded-lg border-white/10 bg-white/5" />
            <select value={device} onChange={(e) => setDevice(e.target.value)} className="h-8 rounded-lg border border-white/10 bg-white/5 px-2 text-white/85">
              <option value="" className="bg-[#16181f]">Any device</option>
              {["desktop", "mobile", "tablet"].map((d) => <option key={d} value={d} className="bg-[#16181f]">{d}</option>)}
            </select>
          </div>
          <div className="mb-3 flex flex-wrap items-center gap-2 text-[11px]">
            <label className="flex cursor-pointer items-center gap-1.5 text-white/60">
              <input type="checkbox" checked={compare} onChange={(e) => setCompare(e.target.checked)} /> Compare with previous period
            </label>
            {compare && (
              <>
                <Input type="date" value={compareStart} onChange={(e) => setCompareStart(e.target.value)} className="h-8 w-36 rounded-lg border-white/10 bg-white/5" />
                <Input type="date" value={compareEnd} onChange={(e) => setCompareEnd(e.target.value)} className="h-8 w-36 rounded-lg border-white/10 bg-white/5" />
              </>
            )}
          </div>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Button onClick={() => runReport(0)} disabled={reportBusy} className="rounded-full bg-[#f0093a] px-5 hover:bg-[#d30734]">
              {reportBusy ? <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> : <Play className="mr-2 h-4 w-4" />} Run report
            </Button>
            {report && report.report.rows.length === report.report.rowCount && report.report.rowCount > 0 && (
              <Button onClick={() => runReport(report.report.startRow + report.report.rowCount)} disabled={reportBusy} variant="outline" className="rounded-full border-white/15 bg-white/5">
                Next page (startRow {report.report.startRow + report.report.rowCount})
              </Button>
            )}
            {report && <Button onClick={exportCsv} variant="outline" className="rounded-full border-white/15 bg-white/5"><Download className="mr-2 h-4 w-4" /> Export CSV</Button>}
            {report && (
              <span className="text-[10px] text-white/35">
                {report.report.property} · {report.report.startDate}→{report.report.endDate} · retrieved {fmtTime(report.retrievedAt)}
              </span>
            )}
          </div>

          {report && (
            <div className="space-y-3">
              {report.report.totals ? (
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                  <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
                    <div className="text-xl font-bold">{report.report.totals.clicks.toLocaleString()}</div>
                    <div className="text-[10px] text-white/50">Clicks</div>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
                    <div className="text-xl font-bold">{report.report.totals.impressions.toLocaleString()}</div>
                    <div className="text-[10px] text-white/50">Impressions</div>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
                    <div className="text-xl font-bold">{(report.report.totals.ctr * 100).toFixed(2)}%</div>
                    <div className="text-[10px] text-white/50">CTR</div>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
                    <div className="text-xl font-bold">{report.report.totals.position.toFixed(1)}</div>
                    <div className="text-[10px] text-white/50">Avg. position</div>
                  </div>
                </div>
              ) : (
                <Note tone="warn" icon={<Info className="h-4 w-4 flex-none" />}>Google returned no rows for these criteria — genuinely zero, or the property is too new (data delay 2–3 days).</Note>
              )}
              {report.report.totalsBasis === "impressions-weighted-rows" && (
                <Note tone="warn" icon={<Info className="h-4 w-4 flex-none" />}>
                  Totals above aggregate the RETURNED rows only (rowLimit {rowLimit}) — they are not the property total.
                </Note>
              )}
              {compare && report.report.compareTotals && (
                <p className="text-[11px] text-white/50">
                  Previous period ({compareStart}→{compareEnd}): {report.report.compareTotals.clicks.toLocaleString()} clicks /{" "}
                  {report.report.compareTotals.impressions.toLocaleString()} impressions
                </p>
              )}
              {report.report.rows.length > 0 ? (
                <GscTable rows={report.report.rows} keyLabel={report.report.dimensions.map((d) => d[0].toUpperCase() + d.slice(1)).join(" + ")} />
              ) : (
                report.report.totals === null && <p className="py-2 text-center text-[13px] text-white/45">No rows returned.</p>
              )}
              {report.report.notes.map((n, i) => (
                <p key={i} className="text-[10px] text-white/40">{n}</p>
              ))}
              <p className="text-[10px] text-white/35">{report.quotaNote}</p>
            </div>
          )}
        </Card>
      )}

      {/* URL inspection */}
      {connected && (
        <Card className="mb-4">
          <CardTitle icon={<Search className="h-4 w-4" />} label="URL inspection (real API, batches of 10)" source="GSC urlInspection" time={null} />
          <div className="mb-2 flex flex-wrap gap-2">
            <Input value={inspectInput} onChange={(e) => setInspectInput(e.target.value)} placeholder="Paste URLs (one or many, whitespace-separated)" className="h-9 min-w-64 flex-1 rounded-full border-white/10 bg-white/5" />
            <Button onClick={enqueueInspections} disabled={inspectBusy} className="rounded-full bg-[#f0093a] px-4 hover:bg-[#d30734]">
              {inspectBusy ? <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> : <Play className="mr-2 h-4 w-4" />} Inspect
            </Button>
          </div>
          {queue.length > 0 && (
            <p className="mb-2 text-[11px] text-[#f7bd63]">
              Queue: {doneCount} done · {queue.length} pending — click Inspect again to continue the queue (resumable).
            </p>
          )}
          <p className="mb-2 text-[10px] text-white/35">
            Quota: 2,000 inspections/day. Results describe Google&apos;s INDEXED version — not a live test of the
            current site. There is no public API for &quot;Request indexing&quot;; use Google&apos;s own UI for that.
          </p>
          {inspections.length > 0 && (
            <div className="max-h-96 space-y-2 overflow-y-auto">
              {inspections.map((r, i) => (
                <div key={`${r.url}-${i}`} className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-[12px]">
                  <p className="truncate font-mono text-[11px] text-white/60">{r.url}</p>
                  {r.ok && r.result?.indexStatusResult ? (
                    <div className="mt-1 flex flex-wrap gap-2 text-[11px]">
                      <span className={cn("rounded-full px-2 py-0.5", r.result.indexStatusResult.verdict === "PASS" ? "bg-emerald-400/15 text-emerald-300" : "bg-[#f5a5241f] text-[#f7bd63]")}>
                        {r.result.indexStatusResult.verdict ?? "?"} — {r.result.indexStatusResult.coverageState ?? "no coverage info"}
                      </span>
                      <span className="text-white/50">canonical: {r.result.indexStatusResult.canonicalUrl ?? "—"}</span>
                      {r.result.indexStatusResult.sitemap && r.result.indexStatusResult.sitemap.length > 0 && (
                        <span className="text-white/40">sitemap: {r.result.indexStatusResult.sitemap[0]}</span>
                      )}
                    </div>
                  ) : (
                    <p className="mt-1 text-[#ff688d]">{r.reason ?? "no result"}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* sitemaps */}
      {connected && (
        <Card className="mb-4">
          <CardTitle icon={<Link2 className="h-4 w-4" />} label="Sitemaps" source="GSC sitemaps" time={null} />
          <div className="mb-2 flex gap-2">
            <Button onClick={loadSitemaps} disabled={sitemapBusy} variant="outline" className="h-8 rounded-full border-white/15 bg-white/5 text-[12px]">
              <RefreshCw className={cn("mr-1.5 h-3.5 w-3.5", sitemapBusy && "animate-spin")} /> Load sitemaps
            </Button>
            {selected && (
              <Button onClick={() => submitSitemap(`${new URL(selected.startsWith("sc-domain:") ? `https://${selected.slice(9)}` : selected).origin}/sitemap.xml`)} disabled={sitemapBusy} variant="outline" className="h-8 rounded-full border-white/15 bg-white/5 text-[12px]">
                Submit /sitemap.xml
              </Button>
            )}
          </div>
          {sitemaps && (
            <div className="space-y-1.5 text-[12px]">
              {sitemaps.length === 0 && <p className="text-white/50">No sitemaps submitted on this property yet.</p>}
              {sitemaps.map((s) => (
                <div key={s.path} className="flex flex-wrap items-center gap-2 rounded-lg border border-white/10 bg-white/[0.02] p-2.5">
                  <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-white/75">{s.path}</span>
                  <span className="text-[10px] text-white/40">submitted {fmtTime(s.lastSubmitted)}</span>
                  {s.isPending && <span className="rounded-full bg-[#f5a5241f] px-2 py-0.5 text-[10px] text-[#f7bd63]">pending</span>}
                  <span className={cn("rounded-full px-2 py-0.5 text-[10px]", s.errors > 0 ? "bg-[#f0093a1f] text-[#ff688d]" : "bg-white/10 text-white/50")}>{s.errors} errors</span>
                  <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-white/50">{s.warnings} warnings</span>
                </div>
              ))}
            </div>
          )}
          <p className="mt-2 text-[10px] text-white/35">
            Submission asks Google to read a sitemap — it does not guarantee crawling, indexing or ranking.
          </p>
        </Card>
      )}

      {/* verification file */}
      <Card>
        <CardTitle icon={<Link2 className="h-4 w-4" />} label="Site verification (URL-prefix)" source="google<TOKEN>.html" time={null} />
        <div className="space-y-2 text-[12px] text-white/65">
          <p>
            For URL-prefix verification: paste the exact filename Google shows (e.g.{" "}
            <code className="font-mono text-[11px]">google1a2b3c.html</code>) and this site will serve the
            verification file at the domain root. Saving the token is <span className="font-semibold">not</span> proof of
            verified ownership — click &quot;Verify&quot; in Search Console.
          </p>
          <p>
            For Domain (<span className="font-mono">sc-domain:</span>) properties, use a DNS TXT record instead —
            StreamPlay cannot verify DNS on your behalf. A static verification file already exists at{" "}
            <code className="font-mono text-[11px]">/google0219847aa23e5a49.html</code>.
          </p>
          <div className="flex gap-2">
            <Input value={verifyFile} onChange={(e) => setVerifyFile(e.target.value)} placeholder="google<token>.html" className="h-9 max-w-xs rounded-full border-white/10 bg-white/5 font-mono text-[12px]" />
            <Button onClick={saveVerifyToken} className="rounded-full bg-[#f0093a] px-4 hover:bg-[#d30734]">Serve token file</Button>
          </div>
          {savedVerify && (
            <p className="text-[11px] text-emerald-400">Now serving /{savedVerify} — finish verification in Search Console.</p>
          )}
        </div>
      </Card>
    </div>
  )
}
