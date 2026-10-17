"use client"

/**
 * Admin Dashboard Overview — every figure comes from /api/admin/overview,
 * which reads the same sources the public app uses (zeo registry, channel
 * catalog, IPTV provider config, the persisted SEO audit store and the
 * documented score model). No sample numbers anywhere:
 *   - a metric without a data source renders an honest "Unavailable" state
 *   - with no audit yet, the SEO panel says so instead of inventing a score
 *   - the chart plots REAL audit history (pages crawled + issue counts)
 */

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useAdminSession } from "@/lib/auth/use-admin-session"

interface Overview {
  catalog: {
    movies: number | null
    series: number | null
    episodes: number | null
    liveChannels: number | null
    liveChannelsHealthy: number | null
  }
  iptv: { configuredCount: number | null; slots: number; configured: boolean; missing: number[] }
  seo: {
    storeAvailable: boolean
    latestScan: null | {
      id: string
      startedAt: string
      finishedAt: string | null
      status: string
      pagesCrawled: number
      counts: { high: number; medium: number; low: number; scope?: string }
      robotsFound: boolean
      sitemapFound: boolean
    }
    siteScore: null | {
      score: number | null
      eligible: number
      excluded: number
      status: string
    }
    topIssues: Array<{ severity: string; check: string; url: string; detail: string }>
    history: Array<{ startedAt: string; pages: number; high: number; medium: number; low: number; status: string }>
    overridesCount: number | null
  }
  integrations: {
    supabaseAuth: boolean
    seoAuditStore: boolean
    googleSearchConsole: { configured: boolean; serviceAccount: boolean }
  }
  errors: string[]
  generatedAt: string
}

const fmt = (n: number | null | undefined) =>
  typeof n === "number" ? n.toLocaleString() : null

function MetricCard(props: {
  icon: string
  tone: string
  glow: string
  badge: string
  label: string
  value: number | null
  caption: string
}) {
  const v = fmt(props.value)
  return (
    <div className="col-6 col-md-4 col-xxl-2">
      <article className="card metric-card h-100" style={{ ["--metric-glow" as string]: props.glow }}>
        <div className="card-body">
          <div className="d-flex justify-content-between align-items-start mb-3">
            <span className={`metric-icon ${props.tone}`}><i className={`bi ${props.icon}`} /></span>
            <span className="badge-outline badge rounded-pill">{props.badge}</span>
          </div>
          {v ? <div className="metric-value">{v}</div> : <div className="metric-value text-body-tertiary">—</div>}
          <div className="small mt-1">{props.label}</div>
          <div className="metric-caption mt-2">{v ? props.caption : "No data source in this deployment"}</div>
        </div>
      </article>
    </div>
  )
}

function timeAgo(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime()
  if (Number.isNaN(ms)) return "—"
  const s = Math.max(0, Math.floor(ms / 1000))
  if (s < 60) return `${s}s ago`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  return `${Math.floor(h / 24)}d ago`
}

export function DashboardOverview() {
  const session = useAdminSession()
  const [data, setData] = useState<Overview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(async () => {
    setRefreshing(true)
    try {
      const res = await fetch("/api/admin/overview", { headers: session.authHeaders(), cache: "no-store" })
      if (!res.ok) throw new Error(`overview ${res.status}`)
      setData((await res.json()) as Overview)
      setError(null)
    } catch {
      setError("Could not load the dashboard metrics. The admin API may be unavailable — try Refresh.")
    } finally {
      setRefreshing(false)
    }
  }, [session])

  useEffect(() => {
    if (session.phase === "signed-in" && !session.denied) void load()
  }, [session.phase, session.denied, load])

  if (error && !data) {
    return (
      <div className="alert alert-warning d-flex align-items-start gap-2" role="alert">
        <i className="bi bi-exclamation-triangle-fill mt-1" />
        <div>{error}</div>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="d-flex align-items-center gap-3 py-5 text-body-secondary">
        <span className="spinner-border spinner-border-sm" style={{ color: "var(--sp-primary)" }} role="status" aria-hidden />
        <span className="small">Loading real platform metrics…</span>
      </div>
    )
  }

  const { catalog, iptv, seo, integrations } = data
  const score = seo.siteScore?.score ?? null
  const scoreColor = score === null ? "var(--sp-muted)" : score >= 80 ? "var(--sp-success)" : score >= 50 ? "var(--sp-warning)" : "var(--sp-danger)"
  const ringPct = score === null ? 0 : Math.max(0, Math.min(100, score))
  const today = new Intl.DateTimeFormat(undefined, { year: "numeric", month: "short", day: "2-digit" }).format(new Date())

  return (
    <>
      {/* ---- header ---- */}
      <div className="d-flex flex-column flex-xl-row align-items-xl-center justify-content-between gap-3 mb-4">
        <div className="d-flex align-items-center gap-3 mb-2">
          <span className="brand-mark" style={{ width: 44, height: 44, borderRadius: 14 }}>
            <i className="bi bi-grid-1x2 fs-5" />
          </span>
          <div>
            <h1 className="page-title mb-0">Admin Dashboard</h1>
            <p className="page-subtitle mb-0">Welcome back. Here is your StreamPlay platform at a glance.</p>
          </div>
        </div>
        <div className="d-flex flex-wrap align-items-center gap-2">
          <span className="small-muted"><i className="bi bi-calendar3 me-1" />{today}</span>
          <span className={`badge rounded-pill px-3 py-2 ${integrations.supabaseAuth ? "bg-success-subtle text-success border border-success-subtle" : "bg-secondary-subtle text-body-secondary"}`}>
            <span className="status-dot me-1" /> {integrations.supabaseAuth ? "Supabase session" : "Session unknown"}
          </span>
          <button className="btn btn-sm btn-outline-secondary" onClick={() => void load()} disabled={refreshing}>
            <i className={`bi bi-arrow-clockwise me-1${refreshing ? " spin" : ""}`} /> Refresh
          </button>
          <Link href="/admin/seo" className="btn btn-primary"><i className="bi bi-search me-1" /> Open SEO Center</Link>
        </div>
      </div>

      {data.errors.length > 0 ? (
        <div className="token-note p-3 mb-4 small">
          <i className="bi bi-info-circle me-2" />
          Partial availability: {data.errors.join(" · ")}
        </div>
      ) : null}

      {/* ---- platform metrics (all real) ---- */}
      <section className="row g-3 mb-4" aria-label="Platform metrics">
        <MetricCard icon="bi-film" tone="bg-primary-subtle text-primary" glow="rgba(237,23,71,.17)" badge="Catalog" label="Movies" value={catalog.movies} caption="From the on-device catalog registry" />
        <MetricCard icon="bi-collection-play" tone="bg-purple-subtle text-purple" glow="rgba(172,106,255,.18)" badge="Catalog" label="Web Series" value={catalog.series} caption="From the on-device catalog registry" />
        <MetricCard icon="bi-tv" tone="bg-success-subtle text-success" glow="rgba(34,211,160,.16)" badge="Live" label="Live TV Channels" value={catalog.liveChannels} caption={catalog.liveChannelsHealthy != null ? `${catalog.liveChannelsHealthy.toLocaleString()} flagged healthy` : "Public channel directory size"} />
        <MetricCard icon="bi-hdd-network" tone="bg-info-subtle text-info" glow="rgba(67,166,255,.18)" badge="Lines" label="IPTV Lines" value={iptv.configuredCount} caption={iptv.configuredCount != null ? `of ${iptv.slots} slots configured${iptv.missing.length ? ` · missing: ${iptv.missing.join(", ")}` : ""}` : "Provider configuration unavailable"} />
        <MetricCard icon="bi-file-earmark-code" tone="bg-warning-subtle text-warning" glow="rgba(255,189,85,.18)" badge="SEO" label="Metadata Overrides" value={seo.overridesCount} caption="Saved page-level SEO edits" />
        <MetricCard icon="bi-shield-lock" tone="bg-purple-subtle text-purple" glow="rgba(172,106,255,.14)" badge="Access" label="Admin Roles" value={null} caption="Roster on Admins & Access" />
      </section>

      {/* ---- SEO health + quick actions + system ---- */}
      <section className="row g-3 mb-4">
        <div className="col-12 col-xxl-5">
          <div className="card h-100">
            <div className="card-body">
              <div className="d-flex align-items-center justify-content-between mb-4">
                <div>
                  <h2 className="section-heading mb-1"><i className="bi bi-shield-check text-primary me-2" />SEO Health</h2>
                  <div className="small-muted">
                    {seo.latestScan
                      ? `Latest audit ${timeAgo(seo.latestScan.startedAt)} · ${seo.latestScan.pagesCrawled.toLocaleString()} pages`
                      : "No audit has been run yet"}
                  </div>
                </div>
                <Link href="/admin/seo" className="btn btn-sm btn-outline-primary">Open details <i className="bi bi-arrow-up-right ms-1" /></Link>
              </div>

              {seo.latestScan ? (
                <div className="d-flex flex-column flex-sm-row align-items-center gap-4">
                  <div className="text-center">
                    <div
                      className="ring"
                      style={{ background: `conic-gradient(${scoreColor} 0 ${ringPct}%, rgba(255,255,255,.08) ${ringPct}% 100%)` }}
                    >
                      <div className="ring-content">
                        <div className="fs-2 fw-bold">{score ?? "—"}</div>
                        <div className="fs-xs text-body-secondary">/100</div>
                      </div>
                    </div>
                    <div className="fw-semibold mt-2" style={{ color: scoreColor }}>
                      {seo.siteScore
                        ? `Site score · ${seo.siteScore.eligible} eligible${seo.siteScore.excluded ? ` · ${seo.siteScore.excluded} excluded` : ""}`
                        : "Score unavailable for this audit"}
                    </div>
                  </div>
                  <div className="flex-grow-1 w-100">
                    <div className="d-flex justify-content-between small mb-2"><span>High-severity issues</span><span className="small-muted">{seo.latestScan.counts.high}</span></div>
                    <div className="progress score-bar mb-3"><div className="progress-bar" style={{ width: `${Math.min(100, seo.latestScan.counts.high)}%`, background: "var(--sp-danger)" }} /></div>
                    <div className="d-flex justify-content-between small mb-2"><span>Warnings</span><span className="small-muted">{seo.latestScan.counts.medium}</span></div>
                    <div className="progress score-bar mb-3"><div className="progress-bar" style={{ width: `${Math.min(100, seo.latestScan.counts.medium)}%`, background: "var(--sp-warning)" }} /></div>
                    <div className="d-flex justify-content-between small mb-2"><span>Minor issues</span><span className="small-muted">{seo.latestScan.counts.low}</span></div>
                    <div className="progress score-bar mb-3"><div className="progress-bar" style={{ width: `${Math.min(100, seo.latestScan.counts.low)}%`, background: "var(--sp-info)" }} /></div>
                    <div className="d-flex justify-content-between small">
                      <span>robots.txt / sitemap</span>
                      <span className="small-muted">
                        {seo.latestScan.robotsFound ? "found" : "missing"} / {seo.latestScan.sitemapFound ? "found" : "missing"}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="text-body-secondary small">
                  <p className="mb-2">The score ring fills from the persisted audit store (documented formula: pages − 20·high − 5·medium − 2·low, averaged over eligible pages). Nothing has been audited yet.</p>
                  <Link href="/admin/seo" className="btn btn-sm btn-primary"><i className="bi bi-play-fill me-1" />Run the first audit</Link>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="col-12 col-md-6 col-xxl-3">
          <div className="card h-100">
            <div className="card-body">
              <div className="d-flex align-items-center gap-2 mb-3">
                <span className="metric-icon bg-primary-subtle text-primary"><i className="bi bi-lightning-charge-fill" /></span>
                <div>
                  <h2 className="section-heading mb-0">Quick Actions</h2>
                  <div className="small-muted">Navigate to common tasks</div>
                </div>
              </div>
              <div className="d-grid gap-2">
                <Link className="quick-action text-decoration-none" href="/admin/seo">
                  <span className="metric-icon bg-primary-subtle text-primary"><i className="bi bi-search" /></span>
                  <span><span className="d-block small fw-semibold">SEO Center</span><span className="footer-note">Audits · metadata · GSC</span></span>
                  <i className="bi bi-chevron-right arrow" />
                </Link>
                <Link className="quick-action text-decoration-none" href="/admin/movies">
                  <span className="metric-icon bg-purple-subtle text-purple"><i className="bi bi-film" /></span>
                  <span><span className="d-block small fw-semibold">Manage Content</span><span className="footer-note">Movies &amp; series registry</span></span>
                  <i className="bi bi-chevron-right arrow" />
                </Link>
                <Link className="quick-action text-decoration-none" href="/admin/streams">
                  <span className="metric-icon bg-success-subtle text-success"><i className="bi bi-tv" /></span>
                  <span><span className="d-block small fw-semibold">Manage Live TV</span><span className="footer-note">Search · unlist · restore</span></span>
                  <i className="bi bi-chevron-right arrow" />
                </Link>
                <Link className="quick-action text-decoration-none" href="/admin/iptv">
                  <span className="metric-icon bg-info-subtle text-info"><i className="bi bi-hdd-network" /></span>
                  <span><span className="d-block small fw-semibold">IPTV Line Management</span><span className="footer-note">Pool status · health checks</span></span>
                  <i className="bi bi-chevron-right arrow" />
                </Link>
                {session.role === "super_admin" ? (
                  <Link className="quick-action text-decoration-none" href="/admin/settings">
                    <span className="metric-icon bg-warning-subtle text-warning"><i className="bi bi-gear" /></span>
                    <span><span className="d-block small fw-semibold">Google API Settings</span><span className="footer-note">Super admin only</span></span>
                    <i className="bi bi-chevron-right arrow" />
                  </Link>
                ) : null}
              </div>
            </div>
          </div>
        </div>

        <div className="col-12 col-md-6 col-xxl-4">
          <div className="card h-100">
            <div className="card-body">
              <div className="d-flex align-items-center justify-content-between mb-3">
                <div>
                  <h2 className="section-heading mb-1"><i className="bi bi-activity text-success me-2" />System Status</h2>
                  <div className="small-muted">Live checks, refreshed on load</div>
                </div>
              </div>
              <div className="d-flex flex-column gap-3">
                <StatusRow label="Application API" ok={true} okText="Operational" badText="Down" note="this dashboard is served by it" />
                <StatusRow label="Supabase auth" ok={integrations.supabaseAuth} okText="Connected" badText="Not configured" note="email + password admin session" />
                <StatusRow label="SEO audit store" ok={integrations.seoAuditStore} okText="Connected" badText="Unavailable" note="scans, pages, issues, overrides" />
                <StatusRow
                  label="Google Search Console"
                  ok={integrations.googleSearchConsole.configured}
                  okText="Configured"
                  badText="Not connected"
                  note={integrations.googleSearchConsole.serviceAccount ? "service account mode" : "OAuth / service key env"}
                />
                <StatusRow label="IPTV provider" ok={iptv.configured} okText={`${iptv.configuredCount ?? 0} lines`} badText="Not configured" note="PlayBeat Xtream pool" />
              </div>
              <hr className="border-secondary-subtle" />
              <h3 className="small fw-bold mb-3">Recent Activity</h3>
              {seo.history.length > 0 ? (
                seo.history.slice(0, 4).map((h) => (
                  <div className="activity-item" key={h.startedAt}>
                    <span className="activity-icon"><i className="bi bi-search" /></span>
                    <div className="flex-grow-1">
                      <div className="small">SEO audit {h.status === "complete" ? "completed" : h.status === "partial" ? "partially completed" : `reported ${h.status}`}</div>
                      <div className="footer-note">{h.pages.toLocaleString()} pages · {h.high} high / {h.medium} warn / {h.low} low</div>
                    </div>
                    <span className="footer-note">{timeAgo(h.startedAt)}</span>
                  </div>
                ))
              ) : (
                <p className="small-muted mb-0">No recorded activity yet — audits and saved SEO edits will appear here.</p>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ---- audit history chart (real stored scans) + recent issues ---- */}
      <section className="row g-3">
        <div className="col-12 col-xl-7">
          <div className="card h-100">
            <div className="card-body">
              <div className="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-3">
                <div>
                  <h2 className="section-heading mb-1">Audit History</h2>
                  <div className="small-muted">Real persisted audits — pages crawled per run and issue counts</div>
                </div>
                <span className="badge-outline badge">{seo.history.length} stored audit{seo.history.length === 1 ? "" : "s"}</span>
              </div>
              {seo.history.length >= 2 ? (
                <AuditHistoryChart history={[...seo.history].reverse()} />
              ) : (
                <div className="text-body-secondary small py-4 text-center">
                  {seo.history.length === 1
                    ? "One audit stored. Run another audit to build the trend line."
                    : "No audit history yet — run an audit in the SEO Center."}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="col-12 col-xl-5">
          <div className="card h-100">
            <div className="card-body">
              <div className="d-flex align-items-start justify-content-between mb-3">
                <div>
                  <h2 className="section-heading mb-1"><i className="bi bi-exclamation-diamond text-primary me-2" />Recent SEO Issues</h2>
                  <div className="small-muted">{seo.latestScan ? "From the latest stored audit" : "No audit yet"}</div>
                </div>
                <Link href="/admin/seo" className="link-info small text-decoration-none">View all <i className="bi bi-arrow-right" /></Link>
              </div>
              {seo.topIssues.length > 0 ? (
                <div className="table-responsive">
                  <table className="table table-hover mb-0">
                    <thead>
                      <tr><th>Page</th><th>Issue</th><th>Severity</th></tr>
                    </thead>
                    <tbody>
                      {seo.topIssues.map((i, idx) => (
                        <tr key={`${i.url}-${i.check}-${idx}`}>
                          <td className="font-monospace text-truncate" style={{ maxWidth: 170 }} title={i.url}>{shortUrl(i.url)}</td>
                          <td>{labelForCheck(i.check)}<div className="footer-note">{i.detail.length > 64 ? `${i.detail.slice(0, 64)}…` : i.detail}</div></td>
                          <td><SeverityBadge severity={i.severity} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="small text-body-secondary mb-0 py-3">
                  {seo.latestScan
                    ? "The latest stored audit reported zero issues."
                    : "Run an audit — real findings will replace this empty state."}
                </p>
              )}
              <div className="token-note p-3 mt-3 small">
                <i className="bi bi-info-circle me-2" />
                Issues are the exact rows persisted by the audit crawler — severity ranks follow the documented model (20 / 5 / 2).
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  )
}

function StatusRow(props: { label: string; ok: boolean; okText: string; badText: string; note?: string }) {
  return (
    <div className="d-flex justify-content-between align-items-center">
      <span className="small">
        <span className={`status-dot me-2 ${props.ok ? "text-success" : "text-secondary"}`} />
        {props.label}
        {props.note ? <span className="footer-note d-block ms-4">{props.note}</span> : null}
      </span>
      <span className={`small ${props.ok ? "text-success" : "small-muted"}`}>{props.ok ? props.okText : props.badText}</span>
    </div>
  )
}

function SeverityBadge({ severity }: { severity: string }) {
  const cls = severity === "high" ? "text-bg-danger" : severity === "medium" ? "text-bg-warning" : "text-bg-info"
  const label = severity === "high" ? "High" : severity === "medium" ? "Medium" : "Low"
  return <span className={`badge ${cls}`}>{label}</span>
}

const CHECK_LABELS: Record<string, string> = {
  "missing-title": "Missing meta title",
  "missing-description": "Missing meta description",
  "title-length": "Meta title length",
  "description-length": "Meta description length",
  "duplicate-title": "Duplicate meta title",
  "duplicate-description": "Duplicate meta description",
  "h1-count": "H1 structure",
  "canonical": "Canonical link",
  "robots-meta": "Meta robots",
  "og-tags": "Open Graph tags",
  "jsonld": "Structured data (JSON-LD)",
  "images-alt": "Image alt text",
  "sitemap-noindex-url": "Sitemap lists non-indexable URL",
  "broken-link": "Broken link",
  "http-error": "HTTP error",
}

function labelForCheck(check: string): string {
  return CHECK_LABELS[check] ?? check.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
}

function shortUrl(u: string): string {
  try {
    const p = new URL(u).pathname
    return p.length > 1 && p.endsWith("/") ? p.slice(0, -1) : p
  } catch {
    return u
  }
}

/** Inline SVG line chart over REAL stored audits — pages crawled (primary) + high-severity issues (secondary). */
function AuditHistoryChart({ history }: { history: Array<{ startedAt: string; pages: number; high: number; medium: number; low: number; status: string }> }) {
  const W = 760
  const H = 255
  const PADL = 54
  const PADR = 16
  const TOP = 25
  const BOTTOM = 214
  const maxPages = Math.max(...history.map((h) => h.pages), 1)
  const maxIssues = Math.max(...history.map((h) => h.high + h.medium + h.low), 1)

  const x = (idx: number) =>
    history.length === 1 ? (PADL + W - PADR) / 2 : PADL + (idx * (W - PADL - PADR)) / (history.length - 1)
  const yPages = (v: number) => BOTTOM - (v / maxPages) * (BOTTOM - TOP)
  const yIssues = (v: number) => BOTTOM - (v / maxIssues) * (BOTTOM - TOP)

  const pointsPages = history.map((h, i) => `${x(i)},${yPages(h.pages)}`).join(" ")
  const pointsIssues = history.map((h, i) => `${x(i)},${yIssues(h.high)}`).join(" ")
  const gridVals = [0, 0.25, 0.5, 0.75, 1]

  return (
    <div className="chart-wrap">
      <svg className="chart-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Audit history: pages crawled per stored audit with high-severity issues">
        {gridVals.map((g) => (
          <line key={g} x1={PADL} y1={TOP + g * (BOTTOM - TOP)} x2={W - PADR} y2={TOP + g * (BOTTOM - TOP)} stroke="#1d3048" strokeWidth={1} />
        ))}
        <g fill="#93a7c2" fontSize={11}>
          {gridVals.map((g) => (
            <text key={g} x={PADL - 12} y={TOP + g * (BOTTOM - TOP) + 4} textAnchor="end">
              {Math.round(maxPages * (1 - g))}
            </text>
          ))}
          {history.map((h, i) => {
            const d = new Date(h.startedAt)
            const label = `${d.getMonth() + 1}/${d.getDate()}`
            const step = Math.ceil(history.length / 8)
            if (i % step !== 0 && i !== history.length - 1) return null
            return (
              <text key={h.startedAt} x={x(i)} y={234} textAnchor="middle">{label}</text>
            )
          })}
        </g>
        <polyline points={pointsPages} fill="none" stroke="#ed1747" strokeWidth={3} strokeLinecap="round" />
        <polyline points={pointsIssues} fill="none" stroke="#ffbd55" strokeWidth={2.5} strokeLinecap="round" strokeDasharray="6 4" />
        {history.map((h, i) => (
          <circle key={`p${h.startedAt}`} cx={x(i)} cy={yPages(h.pages)} r={4} fill="#ed1747">
            <title>{`${new Date(h.startedAt).toLocaleString()} — ${h.pages} pages, ${h.high}/${h.medium}/${h.low}`}</title>
          </circle>
        ))}
      </svg>
      <div className="d-flex flex-wrap gap-3 small-muted mt-2">
        <span><i className="bi bi-circle-fill text-danger me-1" style={{ fontSize: ".55rem" }} />Pages crawled</span>
        <span><i className="bi bi-circle-fill me-1" style={{ fontSize: ".55rem", color: "var(--sp-warning)" }} />High-severity issues</span>
      </div>
    </div>
  )
}
