"use client"

/**
 * SEO Center → Overview tab (default). The owner's dashboard design:
 * health-score gauge + KPI cards, score-breakdown bars, quick actions,
 * technical quick-checks and recent issues.
 *
 * HONESTY RULES (spec): every number comes from the latest COMPLETED stored
 * audit (or the live session audit). With no audit yet everything shows an
 * honest "Not audited yet" state — never zeros dressed up as data, never a
 * fabricated score. Breakdown areas use the SAME documented weight model as
 * the internal score (100 − 20·high − 5·medium − 2·low, per eligible page).
 */

import { useCallback, useEffect, useMemo, useState } from "react"
import {
  Activity,
  ArrowRight,
  Bot,
  CheckCircle2,
  FileCode2,
  Gauge,
  Link2,
  ListChecks,
  Pencil,
  Play,
  Settings2,
  Share2,
  Network,
  TriangleAlert,
  XCircle,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { Card, CardTitle, Note, fmtTime, type Issue, type Severity } from "@/components/seo/shared"
import { computeSiteScore } from "@/lib/seo/score"
import { adminFetch, type AdminRole } from "@/lib/auth/admin-client"

export type SeoTab = "overview" | "audit" | "metadata" | "gsc" | "settings"

interface StoredScanRow {
  id: string
  status: string
  started_at: string
  finished_at: string
  pages_crawled: number
  truncated: boolean
  counts: { high: number; medium: number; low: number; scope?: string }
  robots_found: boolean
  sitemap_found: boolean
}

interface StoredPageRow {
  url: string
  status: number
  ok: boolean
  title_len: number
  canonical: string
  canonical_self: boolean
  indexable: boolean
}

interface ScanDetail {
  available: boolean
  reason?: string
  scan?: StoredScanRow
  issues?: Issue[]
  pages?: StoredPageRow[]
}

const SEVERITY_ORDER: Record<Severity, number> = { high: 0, medium: 1, low: 2 }
const CANONICAL_CHECKS = new Set(["Missing canonical URL", "Canonical points elsewhere"])

/** Same penalty model as the site score, scoped to one issue area. */
function areaScore(issues: Issue[], eligiblePages: number): number | null {
  if (eligiblePages <= 0) return null
  const penalty = issues.reduce(
    (n, i) => n + (i.severity === "high" ? 20 : i.severity === "medium" ? 5 : 2),
    0
  )
  return Math.max(0, Math.round(100 - penalty / eligiblePages))
}

function scoreTone(score: number | null): "good" | "warn" | "bad" | "neutral" {
  if (score == null) return "neutral"
  return score >= 80 ? "good" : score >= 50 ? "warn" : "bad"
}

const TONE_TEXT: Record<string, string> = {
  good: "text-emerald-400",
  warn: "text-[#f7bd63]",
  bad: "text-[#ff688d]",
  neutral: "text-white/40",
}

function ScoreGauge({ score }: { score: number | null }) {
  const R = 34
  const C = 2 * Math.PI * R
  const filled = score == null ? 0 : Math.max(0, Math.min(100, score)) / 100
  const tone = scoreTone(score)
  const verdict =
    score == null ? "Not audited" : score >= 90 ? "Excellent" : score >= 80 ? "Good" : score >= 50 ? "Needs work" : "Critical"
  const stroke =
    tone === "good" ? "#34d399" : tone === "warn" ? "#f5a524" : tone === "bad" ? "#f0093a" : "#3a4150"
  return (
    <div className="flex items-center gap-4">
      <div className="relative h-24 w-24 flex-none">
        <svg viewBox="0 0 84 84" className="h-24 w-24 -rotate-90">
          <circle cx="42" cy="42" r={R} fill="none" stroke="#232833" strokeWidth="8" />
          <circle
            cx="42"
            cy="42"
            r={R}
            fill="none"
            stroke={stroke}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={`${C * filled} ${C}`}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className={cn("text-2xl font-bold", TONE_TEXT[tone])}>{score ?? "—"}</span>
          <span className="text-[9px] text-white/40">SEO score</span>
        </div>
      </div>
      <div>
        <p className={cn("text-sm font-semibold", TONE_TEXT[tone])}>{verdict}</p>
        <p className="mt-0.5 max-w-[180px] text-[10px] leading-relaxed text-white/40">
          Internal health model over eligible pages of the last completed audit — not a Google ranking score.
        </p>
      </div>
    </div>
  )
}

function BreakdownBar({ label, score, icon }: { label: string; score: number | null; icon: React.ReactNode }) {
  const tone = scoreTone(score)
  const color = tone === "good" ? "bg-emerald-400" : tone === "warn" ? "bg-[#f5a524]" : tone === "bad" ? "bg-[#f0093a]" : "bg-white/15"
  return (
    <div className="flex items-center gap-2">
      <span className="flex h-6 w-6 flex-none items-center justify-center rounded-md bg-white/5 text-white/50">{icon}</span>
      <span className="w-44 flex-none truncate text-[12px] text-white/70">{label}</span>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
        <div className={cn("h-full rounded-full transition-all", color)} style={{ width: `${score ?? 0}%` }} />
      </div>
      <span className={cn("w-10 flex-none text-right text-[12px] font-semibold", TONE_TEXT[tone])}>
        {score == null ? "—" : `${score}%`}
      </span>
    </div>
  )
}

function QuickCheck({ ok, label, detail }: { ok: boolean | null; label: string; detail: string }) {
  return (
    <div className="flex items-center gap-2 text-[12px]">
      {ok === null ? (
        <span className="h-4 w-4 flex-none rounded-full border border-white/20" aria-hidden />
      ) : ok ? (
        <CheckCircle2 className="h-4 w-4 flex-none text-emerald-400" />
      ) : (
        <XCircle className="h-4 w-4 flex-none text-[#ff688d]" />
      )}
      <span className="flex-1 text-white/70">{label}</span>
      <span className="text-[10px] text-white/35">{detail}</span>
    </div>
  )
}

export function OverviewPanel({
  role,
  dataVersion,
  onRunAudit,
  onGoTab,
  overridesCount,
  registryEligible,
  auditBusy,
}: {
  role: AdminRole | null
  dataVersion: number
  onRunAudit: () => void
  onGoTab: (t: SeoTab) => void
  overridesCount: number | null
  registryEligible: number | null
  auditBusy: boolean
}) {
  const [detail, setDetail] = useState<ScanDetail | null>(null)
  const [historyUnavailable, setHistoryUnavailable] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    setLoading(true)
    void (async () => {
      try {
        // latest completed scan → full detail (pages + issues)
        const listRes = await adminFetch("/api/admin/seo/scans")
        if (!alive) return
        if (listRes.status === 401 || listRes.status === 403) return // session gate re-renders login
        if (!listRes.ok) {
          setHistoryUnavailable("scan history request failed")
          setDetail(null)
          return
        }
        const list = (await listRes.json()) as { available?: boolean; reason?: string; scans?: StoredScanRow[] }
        if (list.available === false) {
          setHistoryUnavailable(list.reason ?? "storage unavailable")
          setDetail(null)
          return
        }
        setHistoryUnavailable(null)
        const latest = (list.scans ?? []).find((s) => s.status === "complete")
        if (!latest) {
          setDetail({ available: true })
          return
        }
        const detRes = await adminFetch(`/api/admin/seo/scans?id=${encodeURIComponent(latest.id)}`)
        if (!alive) return
        if (!detRes.ok) {
          setDetail({ available: true })
          return
        }
        setDetail((await detRes.json()) as ScanDetail)
      } catch {
        if (alive) {
          setHistoryUnavailable("network error")
          setDetail(null)
        }
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => {
      alive = false
    }
  }, [dataVersion])

  const pages = detail?.pages ?? []
  const issues = detail?.issues ?? []
  const scan = detail?.scan ?? null

  const siteScore = useMemo(() => {
    if (pages.length === 0) return null
    return computeSiteScore(
      pages.map((p) => ({
        url: p.url,
        status: p.status,
        checksCompleted: p.status === 200 && (p.title_len > 0 || p.canonical !== ""),
        indexable: p.indexable,
      })),
      issues.map((i) => ({ severity: i.severity, url: i.url.split(" | ")[0] }))
    )
  }, [pages, issues])

  const eligible = siteScore?.eligiblePages ?? 0

  const breakdown = useMemo(() => {
    const by = (f: (i: Issue) => boolean) => areaScore(issues.filter(f), eligible)
    const indexableEligible = pages.filter((p) => p.status === 200 && (p.title_len > 0 || p.canonical !== "")).length
    const indexableCount = pages.filter((p) => p.status === 200 && (p.title_len > 0 || p.canonical !== "") && p.indexable).length
    return [
      { key: "metadata", label: "Metadata (titles & descriptions)", score: by((i) => i.category === "metadata" && !CANONICAL_CHECKS.has(i.check)), icon: <FileCode2 className="h-3.5 w-3.5" /> },
      {
        key: "indexability",
        label: "Indexability (robots & noindex)",
        score: indexableEligible > 0 ? Math.round((indexableCount / indexableEligible) * 100) : null,
        icon: <Bot className="h-3.5 w-3.5" />,
      },
      { key: "crawl", label: "Crawlability (reach & sitemap signals)", score: by((i) => i.category === "crawl"), icon: <Activity className="h-3.5 w-3.5" /> },
      { key: "canonical", label: "Canonical URLs", score: by((i) => CANONICAL_CHECKS.has(i.check)), icon: <Link2 className="h-3.5 w-3.5" /> },
      { key: "content", label: "Content (headings, media, lang)", score: by((i) => i.category === "content"), icon: <ListChecks className="h-3.5 w-3.5" /> },
      { key: "social", label: "Social (Open Graph & Twitter)", score: by((i) => i.category === "social"), icon: <Share2 className="h-3.5 w-3.5" /> },
      { key: "structure", label: "Structure (layout & links)", score: by((i) => i.category === "structure"), icon: <Network className="h-3.5 w-3.5" /> },
      {
        key: "sitemap",
        label: "Sitemap health (evidence)",
        score: scan ? (scan.robots_found ? 50 : 0) + (scan.sitemap_found ? 50 : 0) : null,
        icon: <Gauge className="h-3.5 w-3.5" />,
      },
    ]
  }, [issues, eligible, pages, scan])

  const recentIssues = useMemo(
    () => [...issues].sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]).slice(0, 8),
    [issues]
  )

  const selfCanonicalPct = useMemo(() => {
    const eligiblePages = pages.filter((p) => p.status === 200 && (p.title_len > 0 || p.canonical !== ""))
    if (eligiblePages.length === 0) return null
    const self = eligiblePages.filter((p) => p.canonical_self).length
    return Math.round((self / eligiblePages.length) * 100)
  }, [pages])

  const homepageOk = useMemo(() => {
    const hp = pages.find((p) => {
      try {
        return new URL(p.url).pathname === "/"
      } catch {
        return false
      }
    })
    return hp ? hp.status === 200 : null
  }, [pages])

  const pct = (n: number) => (eligible > 0 ? `${Math.round((n / eligible) * 100)}%` : "—")

  return (
    <div className="space-y-4">
      {historyUnavailable && (
        <Note tone="warn" icon={<TriangleAlert className="h-4 w-4 flex-none" />}>
          Audit storage unavailable: {historyUnavailable}. Run an audit in the Audit tab — until one is stored, this
          overview has no data to show (and it will not invent any). Storage setup: run{" "}
          <code className="font-mono text-[11px]">supabase/schema-seo-all-in-one.sql</code> in the Supabase SQL Editor.
        </Note>
      )}
      {auditBusy && (
        <Note tone="info" icon={<Play className="h-4 w-4 flex-none animate-pulse" />}>
          An audit is running right now — this overview reflects the last COMPLETED audit and updates when the new one
          is stored.
        </Note>
      )}

      {/* ---------- KPI row ---------- */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        <Card className="col-span-2">
          <ScoreGauge score={siteScore?.score ?? null} />
        </Card>
        <Card>
          <div className="text-2xl font-bold">{scan ? String(scan.pages_crawled) : "—"}</div>
          <div className="mt-0.5 text-[11px] text-white/50">Pages audited</div>
          <div className="mt-1 text-[10px] text-white/35">
            {scan
              ? registryEligible != null
                ? `of ${registryEligible} eligible routes (last scan)`
                : "last completed scan"
              : "no completed audit yet"}
          </div>
        </Card>
        <Card>
          <div className={cn("text-2xl font-bold", siteScore ? "text-emerald-400" : "text-white/40")}>
            {siteScore ? String(siteScore.pass) : "—"}
          </div>
          <div className="mt-0.5 text-[11px] text-white/50">Passed checks</div>
          <div className="mt-1 text-[10px] text-white/35">{siteScore ? pct(siteScore.pass) : "pages without issues"}</div>
        </Card>
        <Card>
          <div className={cn("text-2xl font-bold", siteScore && siteScore.warning > 0 ? "text-[#f7bd63]" : "text-white/40")}>
            {siteScore ? String(siteScore.warning) : "—"}
          </div>
          <div className="mt-0.5 text-[11px] text-white/50">Warnings</div>
          <div className="mt-1 text-[10px] text-white/35">{siteScore ? pct(siteScore.warning) : "medium issues"}</div>
        </Card>
        <Card>
          <div className={cn("text-2xl font-bold", siteScore && siteScore.error > 0 ? "text-[#ff688d]" : "text-white/40")}>
            {siteScore ? String(siteScore.error) : "—"}
          </div>
          <div className="mt-0.5 text-[11px] text-white/50">Errors</div>
          <div className="mt-1 text-[10px] text-white/35">{siteScore ? pct(siteScore.error) : "high issues"}</div>
        </Card>
        <Card>
          <div className="text-2xl font-bold">{overridesCount != null ? String(overridesCount) : "—"}</div>
          <div className="mt-0.5 text-[11px] text-white/50">Page overrides</div>
          <div className="mt-1 text-[10px] text-white/35">pages with custom SEO</div>
        </Card>
        <Card>
          <div className="text-2xl font-bold">{scan ? fmtTime(scan.finished_at).split(",")[0] : "—"}</div>
          <div className="mt-0.5 text-[11px] text-white/50">Last audit</div>
          <div className="mt-1 text-[10px] text-white/35">{scan ? fmtTime(scan.finished_at).split(",")[1]?.trim() ?? "" : "run your first audit"}</div>
          <Button
            onClick={onRunAudit}
            disabled={auditBusy}
            size="sm"
            className="mt-2 h-7 rounded-full bg-[#f0093a] px-3 text-[11px] hover:bg-[#d30734] disabled:opacity-40"
          >
            <Play className="mr-1 h-3 w-3" /> {auditBusy ? "Running…" : "Run audit"}
          </Button>
        </Card>
      </div>

      {/* ---------- breakdown + right rail ---------- */}
      <div className="grid gap-3 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardTitle
            icon={<Gauge className="h-4 w-4 text-[#ff567a]" />}
            label="SEO score breakdown"
            source={scan ? `latest audit ${fmtTime(scan.finished_at)}` : "needs a completed audit"}
          />
          <div className="space-y-2.5 pt-1">
            {breakdown.map((b) => (
              <BreakdownBar key={b.key} label={b.label} score={b.score} icon={b.icon} />
            ))}
          </div>
          <p className="mt-3 text-[10px] leading-relaxed text-white/30">
            Per-area health = 100 − (20·high + 5·medium + 2·low) ÷ eligible pages — the same documented weights as the
            internal site score, scoped to that area's real audit issues. Indexability = share of eligible pages that
            are indexable. Sitemap health = robots.txt + sitemap.xml evidence from the scan.
          </p>
        </Card>

        <div className="space-y-3">
          <Card>
            <CardTitle icon={<Play className="h-4 w-4 text-[#ff567a]" />} label="Quick actions" />
            <div className="space-y-2">
              <Button onClick={onRunAudit} disabled={auditBusy} className="h-9 w-full justify-center rounded-full bg-[#f0093a] text-[12px] hover:bg-[#d30734] disabled:opacity-40">
                <Play className="mr-1.5 h-3.5 w-3.5" /> Run full audit
              </Button>
              <Button onClick={() => onGoTab("metadata")} variant="outline" className="h-9 w-full justify-start rounded-full border-white/15 bg-white/5 text-[12px] hover:bg-white/10">
                <Pencil className="mr-1.5 h-3.5 w-3.5" /> Page editor (metadata)
              </Button>
              <Button onClick={() => onGoTab("audit")} variant="outline" className="h-9 w-full justify-start rounded-full border-white/15 bg-white/5 text-[12px] hover:bg-white/10">
                <ListChecks className="mr-1.5 h-3.5 w-3.5" /> Audit details & history
              </Button>
              <Button onClick={() => onGoTab("gsc")} variant="outline" className="h-9 w-full justify-start rounded-full border-white/15 bg-white/5 text-[12px] hover:bg-white/10">
                <Share2 className="mr-1.5 h-3.5 w-3.5" /> Search Console
              </Button>
              {role === "super_admin" && (
                <Button onClick={() => onGoTab("settings")} variant="outline" className="h-9 w-full justify-start rounded-full border-white/15 bg-white/5 text-[12px] hover:bg-white/10">
                  <Settings2 className="mr-1.5 h-3.5 w-3.5" /> SEO settings & API keys
                </Button>
              )}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <Button onClick={() => window.open("/robots.txt", "_blank")} variant="outline" className="h-8 justify-center rounded-full border-white/15 bg-white/5 text-[11px] hover:bg-white/10">
                  robots.txt <ArrowRight className="ml-1 h-3 w-3" />
                </Button>
                <Button onClick={() => window.open("/sitemap.xml", "_blank")} variant="outline" className="h-8 justify-center rounded-full border-white/15 bg-white/5 text-[11px] hover:bg-white/10">
                  sitemap.xml <ArrowRight className="ml-1 h-3 w-3" />
                </Button>
              </div>
            </div>
          </Card>

          <Card>
            <CardTitle icon={<CheckCircle2 className="h-4 w-4 text-[#ff567a]" />} label="Technical quick-checks" source={scan ? "real evidence" : "needs an audit"} />
            <div className="space-y-2 pt-1">
              <QuickCheck ok={scan ? scan.robots_found : null} label="robots.txt reachable" detail={scan ? (scan.robots_found ? "found" : "missing") : "—"} />
              <QuickCheck ok={scan ? scan.sitemap_found : null} label="sitemap.xml reachable" detail={scan ? (scan.sitemap_found ? "found" : "missing") : "—"} />
              <QuickCheck ok={selfCanonicalPct == null ? null : selfCanonicalPct === 100} label="Self-canonical pages" detail={selfCanonicalPct == null ? "—" : `${selfCanonicalPct}%`} />
              <QuickCheck ok={homepageOk} label="Homepage returns 200" detail={homepageOk == null ? "not in last scan" : homepageOk ? "yes" : "check audit"} />
            </div>
          </Card>
        </div>
      </div>

      {/* ---------- recent issues ---------- */}
      <Card>
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-[13px] font-semibold text-white/85">
            <TriangleAlert className="h-4 w-4 text-[#ff567a]" /> Recent issues
          </p>
          <button onClick={() => onGoTab("audit")} className="flex items-center gap-1 text-[11px] text-[#ff688d] hover:underline">
            View all issues <ArrowRight className="h-3 w-3" />
          </button>
        </div>
        {recentIssues.length === 0 ? (
          <p className="rounded-xl border border-white/10 bg-white/[0.02] p-4 text-[12px] text-white/45">
            {scan
              ? "The latest completed audit found no issues on the pages it checked."
              : "No completed audit yet — run one to see real findings here."}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-white/10">
            <table className="w-full text-left text-[12px]">
              <thead>
                <tr className="border-b border-white/10 text-white/50">
                  <th className="px-3 py-2 font-medium">Severity</th>
                  <th className="px-3 py-2 font-medium">Issue</th>
                  <th className="px-3 py-2 font-medium">Path</th>
                  <th className="px-3 py-2 font-medium">Category</th>
                </tr>
              </thead>
              <tbody>
                {recentIssues.map((i, idx) => (
                  <tr key={`${i.check}-${i.url}-${idx}`} className="border-b border-white/5 last:border-0">
                    <td className="px-3 py-2">
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase",
                          i.severity === "high" ? "bg-[#f0093a1f] text-[#ff688d]" : i.severity === "medium" ? "bg-[#f5a5241f] text-[#f7bd63]" : "bg-[#7c879726] text-[#a8b3c2]"
                        )}
                      >
                        {i.severity}
                      </span>
                    </td>
                    <td className="max-w-[260px] truncate px-3 py-2 text-white/85">{i.check}</td>
                    <td className="max-w-[240px] truncate px-3 py-2 text-white/55">{i.url.split(" | ")[0]}</td>
                    <td className="px-3 py-2 text-white/45">{i.category}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {loading && <p className="animate-pulse text-[11px] text-white/30">Loading latest audit…</p>}
    </div>
  )
}
