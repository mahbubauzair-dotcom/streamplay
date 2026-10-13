/**
 * Persistence for the SEO audit module — raw PostgREST via fetch, exactly
 * like lib/stream-flags.ts. The Supabase anon key is a SERVER-side env var
 * and never ships to the browser; tables are RLS-enabled (see
 * supabase/schema-seo.sql). All API routes check ADMIN_TOKEN before any of
 * these functions is reachable.
 *
 * Every function degrades gracefully: with Supabase unconfigured the module
 * still runs and reports persisted:false instead of pretending.
 */

const SUPABASE_URL = process.env.SUPABASE_URL
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY

export function seoStoreAvailable(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY)
}

function headers(extra: Record<string, string> = {}): Record<string, string> {
  return {
    apikey: SUPABASE_ANON_KEY as string,
    authorization: `Bearer ${SUPABASE_ANON_KEY as string}`,
    "content-type": "application/json",
    ...extra,
  }
}

async function rest<T>(
  path: string,
  init?: RequestInit & { prefer?: string }
): Promise<T[] | null> {
  if (!seoStoreAvailable()) return null
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      ...init,
      headers: headers(init?.prefer ? { prefer: init.prefer } : {}),
    })
    if (!res.ok) return null
    const text = await res.text()
    if (!text) return []
    return JSON.parse(text) as T[]
  } catch {
    return null
  }
}

// ---------- scan rows ----------

export interface SeoScanRow {
  id: string
  origin: string
  started_at: string
  finished_at: string
  status: string
  duration_ms: number
  pages_crawled: number
  truncated: boolean
  counts: { high: number; medium: number; low: number }
  robots_found: boolean
  sitemap_found: boolean
}

export async function insertScan(scan: SeoScanRow): Promise<boolean> {
  const rows = await rest("seo_scans", {
    method: "POST",
    body: JSON.stringify(scan),
    prefer: "resolution=merge-duplicates",
  })
  return rows !== null
}

export async function listScans(limit = 20): Promise<SeoScanRow[] | null> {
  return rest<SeoScanRow>(
    `seo_scans?select=*&order=started_at.desc&limit=${Math.min(50, Math.max(1, limit))}`
  )
}

export async function getScan(id: string): Promise<SeoScanRow | null> {
  const rows = await rest<SeoScanRow>(`seo_scans?select=*&id=eq.${encodeURIComponent(id)}`)
  return rows && rows.length > 0 ? rows[0] : null
}

// ---------- issue rows ----------

export interface SeoIssueRow {
  id: number
  scan_id: string
  severity: string
  category: string
  check: string
  url: string
  detail: string
  fix: string
}

export async function insertIssues(scanId: string, issues: SeoIssueRow[]): Promise<boolean> {
  if (issues.length === 0) return true
  const rows = await rest("seo_issues", {
    method: "POST",
    body: JSON.stringify(issues.map((i) => ({ ...i, id: undefined, scan_id: scanId }))),
  })
  return rows !== null
}

export async function getIssues(scanId: string): Promise<SeoIssueRow[]> {
  const rows = await rest<SeoIssueRow>(
    `seo_issues?select=*&scan_id=eq.${encodeURIComponent(scanId)}&order=severity.asc,id.asc`
  )
  return rows ?? []
}

// ---------- page rows ----------

export interface SeoPageRow {
  scan_id: string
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

export async function insertPages(scanId: string, pages: SeoPageRow[]): Promise<boolean> {
  if (pages.length === 0) return true
  const rows = await rest("seo_pages", {
    method: "POST",
    body: JSON.stringify(pages.map((p) => ({ ...p, scan_id: scanId }))),
  })
  return rows !== null
}

export async function getPages(scanId: string): Promise<SeoPageRow[]> {
  const rows = await rest<SeoPageRow>(`seo_pages?select=*&scan_id=eq.${encodeURIComponent(scanId)}`)
  return rows ?? []
}

// ---------- oauth token storage (single row per provider) ----------

export interface GscTokenRow {
  provider: string
  refresh_token: string
  connected_at: string
}

export async function getGscToken(): Promise<GscTokenRow | null> {
  const rows = await rest<GscTokenRow>(`seo_gsc_tokens?select=*&provider=eq.gsc`)
  return rows && rows.length > 0 ? rows[0] : null
}

export async function setGscToken(refreshToken: string): Promise<boolean> {
  const rows = await rest("seo_gsc_tokens", {
    method: "POST",
    body: JSON.stringify({ provider: "gsc", refresh_token: refreshToken, connected_at: new Date().toISOString() }),
    prefer: "resolution=merge-duplicates",
  })
  return rows !== null
}

export async function clearGscToken(): Promise<boolean> {
  if (!seoStoreAvailable()) return false
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/seo_gsc_tokens?provider=eq.gsc`, {
      method: "DELETE",
      headers: headers(),
    })
    return res.ok
  } catch {
    return false
  }
}

// ---------- gsc snapshots (history of "Refresh Data" pulls) ----------

export async function saveGscSnapshot(origin: string, property: string, data: unknown): Promise<boolean> {
  const rows = await rest("seo_gsc_snapshots", {
    method: "POST",
    body: JSON.stringify({ origin, property, fetched_at: new Date().toISOString(), data }),
  })
  return rows !== null
}

export async function listGscSnapshots(origin: string, limit = 10): Promise<{ fetched_at: string; data: unknown }[] | null> {
  const rows = await rest<{ fetched_at: string; data: unknown }>(
    `seo_gsc_snapshots?select=fetched_at,data&origin=eq.${encodeURIComponent(origin)}&order=fetched_at.desc&limit=${Math.min(50, Math.max(1, limit))}`
  )
  return rows
}
