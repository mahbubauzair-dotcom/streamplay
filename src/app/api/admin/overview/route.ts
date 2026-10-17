import { NextRequest, NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"
import { getZeoMeta } from "@/lib/zeo"
import { getMeta } from "@/lib/catalog"
import { getProviderConfig } from "@/lib/provider/config"
import { gscConfigured, serviceAccount } from "@/lib/seo/gsc"
import {
  listScans,
  getPages,
  getIssues,
  seoStoreAvailable,
  listMetadataOverrides,
  type SeoIssueRow,
  type SeoPageRow,
} from "@/lib/seo/store"
import { computeSiteScore, type SiteScore } from "@/lib/seo/score"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 30

/**
 * GET /api/admin/overview — Dashboard Overview metrics, ALL REAL.
 *
 * Every number comes from the same sources the rest of the app uses:
 *   - catalog counts: data/zeo SQLite registry (getZeoMeta) + live channel
 *     meta (catalog.getMeta) — the exact dataset the public pages render
 *   - IPTV lines: provider config (server-side; secrets never leave)
 *   - SEO: the persisted audit store (seo_scans / seo_pages / seo_issues)
 *     and the documented score model (src/lib/seo/score.ts)
 *   - GSC / auth / store status: env + token probes
 *
 * Unavailable sources surface as null with a reason — the dashboard renders
 * honest "unavailable / not yet audited" states, never sample numbers.
 */
export async function GET(req: NextRequest) {
  const gate = await requireAdmin(req)
  if (!gate.ok) return gate.response

  const errors: string[] = []

  // ---------- catalog (sync, local DB) ----------
  let catalog: {
    movies: number | null
    series: number | null
    episodes: number | null
    liveChannels: number | null
    liveChannelsHealthy: number | null
  } = { movies: null, series: null, episodes: null, liveChannels: null, liveChannelsHealthy: null }
  try {
    const vod = getZeoMeta()
    const live = getMeta()
    catalog = {
      movies: vod.movies,
      series: vod.series,
      episodes: vod.episodes,
      liveChannels: live.stats.channels,
      liveChannelsHealthy: live.stats.healthy ?? null,
    }
  } catch {
    errors.push("catalog dataset unavailable in this environment")
  }

  // ---------- IPTV lines (config only — no secrets in the response) ----------
  let iptv: { configuredCount: number | null; slots: number; configured: boolean; missing: number[] } = {
    configuredCount: null,
    slots: 7,
    configured: false,
    missing: [],
  }
  try {
    const cfg = getProviderConfig()
    iptv = {
      configuredCount: cfg.configuredCount,
      slots: 7,
      configured: cfg.configured,
      missing: cfg.missing,
    }
  } catch {
    errors.push("IPTV provider configuration unavailable")
  }

  // ---------- SEO audit store ----------
  const storeAvailable = await Promise.resolve(seoStoreAvailable()).catch(() => false)
  let seo: {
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
    siteScore: SiteScore | null
    topIssues: Array<Pick<SeoIssueRow, "severity" | "check" | "url" | "detail">>
    history: Array<{ startedAt: string; pages: number; high: number; medium: number; low: number; status: string }>
    overridesCount: number | null
  } = {
    storeAvailable,
    latestScan: null,
    siteScore: null,
    topIssues: [],
    history: [],
    overridesCount: null,
  }

  if (storeAvailable) {
    const scans = await listScans(12).catch(() => null)
    if (scans && scans.length > 0) {
      const latest = scans[0]
      seo.latestScan = {
        id: latest.id,
        startedAt: latest.started_at,
        finishedAt: latest.finished_at,
        status: latest.status,
        pagesCrawled: latest.pages_crawled,
        counts: {
          high: latest.counts?.high ?? 0,
          medium: latest.counts?.medium ?? 0,
          low: latest.counts?.low ?? 0,
          scope: latest.counts?.scope,
        },
        robotsFound: latest.robots_found,
        sitemapFound: latest.sitemap_found,
      }
      seo.history = scans.map((s) => ({
        startedAt: s.started_at,
        pages: s.pages_crawled,
        high: s.counts?.high ?? 0,
        medium: s.counts?.medium ?? 0,
        low: s.counts?.low ?? 0,
        status: s.status,
      }))

      const issues = (await getIssues(latest.id).catch(() => [])) ?? []

      // REAL site score: the documented model over the latest scan's pages
      const pages: SeoPageRow[] = (await getPages(latest.id).catch(() => [])) ?? []
      if (pages.length > 0) {
        const siteIssues = issues.map((i) => ({
          url: i.url.split(" | ")[0],
          severity: i.severity as "high" | "medium" | "low",
        }))
        const scored = computeSiteScore(
          pages.map((p) => ({
            url: p.url,
            status: p.status,
            checksCompleted: p.ok,
            indexable: p.indexable,
          })),
          siteIssues
        )
        seo.siteScore = scored
      }
      const rank: Record<string, number> = { high: 0, medium: 1, low: 2 }
      seo.topIssues = issues
        .sort((a, b) => (rank[a.severity] ?? 3) - (rank[b.severity] ?? 3))
        .slice(0, 6)
        .map((i) => ({ severity: i.severity, check: i.check, url: i.url, detail: i.detail }))
    }
    const overrides = await listMetadataOverrides(5000).catch(() => null)
    if (overrides) seo.overridesCount = overrides.length
  } else {
    errors.push("SEO audit store unavailable (Supabase REST not reachable)")
  }

  // ---------- integrations ----------
  const integrations = {
    supabaseAuth: true, // requireAdmin above already proved the session + role
    seoAuditStore: storeAvailable,
    googleSearchConsole: {
      configured: gscConfigured(),
      serviceAccount: Boolean(serviceAccount()),
    },
  }

  return NextResponse.json(
    { catalog, iptv, seo, integrations, errors, generatedAt: new Date().toISOString() },
    { headers: { "cache-control": "no-store" } }
  )
}
