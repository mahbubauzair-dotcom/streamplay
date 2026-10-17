/**
 * Google Search Console API client (server-side only).
 *
 * Auth, in priority order:
 *  1. Service account (GSC_SERVICE_ACCOUNT_B64 = base64 of the GCP service-account
 *     JSON key) — RS256 JWT exchanged for an access token at Google's token
 *     endpoint. The service account's email must be added as an OWNER on the
 *     Search Console property (GSC Settings → Users and permissions).
 *  2. Owner OAuth refresh token (stored server-side in Supabase by the admin
 *     OAuth flow).
 *
 * Reads REAL data: site list, search analytics (clicks / impressions / CTR /
 * position), sitemaps, and a URL-inspection for the homepage.
 *
 * Honesty rules enforced here:
 *  - "not_configured" (no auth env vars) ≠ "not_connected" (env ok, owner
 *    never consented / SA has no property) ≠ "error" (Google rejected the
 *    call) ≠ empty rows.
 *  - Zero rows from Google are reported as zero WITH the caveat that a
 *    newly-verified property can also legitimately have no data yet.
 *  - Nothing is ever fabricated: no synthetic rankings, no estimated traffic.
 */

import crypto from "node:crypto"
import { getGscToken, clearGscToken, getSetting } from "./store"

const GSC_API = "https://searchconsole.googleapis.com/webmasters/v3"
const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token"
export const GSC_SCOPE = "https://www.googleapis.com/auth/webmasters.readonly"
/** Full (read-write) scope — required ONLY for sitemap submission. The
 * upgrade is always an explicit owner action (reconnect button), never silent. */
export const GSC_SCOPE_FULL = "https://www.googleapis.com/auth/webmasters"

export type GscState =
  | { status: "not_configured" }
  | { status: "not_connected" }
  | { status: "error"; reason: string }

export interface GscSnapshot {
  property: string
  propertyKind: string // "sc-domain" | "url" | "unknown"
  permissionLevel: string
  fetchedAt: string
  rangeDays: number
  totals: { clicks: number; impressions: number; ctr: number; position: number } | null
  zeroNote: string | null
  topQueries: { keys: string[]; clicks: number; impressions: number; ctr: number; position: number }[]
  topPages: { keys: string[]; clicks: number; impressions: number; ctr: number; position: number }[]
  sitemaps: { path: string; lastSubmitted: string | null; isPending: boolean; errors: number; warnings: number }[]
  homepageInspection: {
    coverageState: string | null
    indexingState: string | null
    robotsTxtState: string | null
    canonicalUrl: string | null
    verdict: string | null
  } | null
  inspectionNote: string | null
}

interface CachedSnapshot {
  at: number
  data: GscSnapshot
}
const cache = new Map<string, CachedSnapshot>()
const CACHE_TTL = 15 * 60 * 1000

export function oauthConfigured(): boolean {
  return Boolean(process.env.GOOGLE_OAUTH_CLIENT_ID && process.env.GOOGLE_OAUTH_CLIENT_SECRET)
}

/**
 * OAuth client credentials — env first (recommended), then the super-admin
 * managed settings store (seo_settings keys google_oauth_client_id /
 * google_oauth_client_secret, written only via the service-role key by
 * /api/admin/seo/google-credentials). Values NEVER reach the client: only
 * masked status is exposed by the API.
 */
export interface OAuthCreds {
  clientId: string
  clientSecret: string
  source: "env" | "database"
}

export async function oauthCredentials(): Promise<OAuthCreds | null> {
  // Owner-saved credentials (SEO Settings → server-side seo_settings) WIN:
  // the owner manages keys from the Dashboard, so a saved value must take
  // effect even when deployment env vars are present. Environment is the
  // bootstrap fallback so a deployment works before anything is saved.
  try {
    const [dbId, dbSecret] = await Promise.all([
      getSetting("google_oauth_client_id"),
      getSetting("google_oauth_client_secret"),
    ])
    if (dbId && dbSecret) return { clientId: dbId, clientSecret: dbSecret, source: "database" }
  } catch {
    /* store unavailable — env-only */
  }
  const envId = process.env.GOOGLE_OAUTH_CLIENT_ID
  const envSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET
  if (envId && envSecret) return { clientId: envId, clientSecret: envSecret, source: "env" }
  return null
}

/** Async readiness for route guards: env OR stored credentials OR service account. */
export async function oauthReady(): Promise<boolean> {
  if (oauthConfigured()) return true
  if (serviceAccount()) return true
  return (await oauthCredentials()) !== null
}

// ---------- service account (JWT bearer) support ----------

export interface ServiceAccount {
  client_email: string
  private_key: string
}

const SA_JSON_VARS = ["GOOGLE_SERVICE_ACCOUNT_JSON", "GSC_SERVICE_ACCOUNT_B64"] as const

interface SaParse {
  sa: ServiceAccount | null
  /** Human-readable reason the configured credential could not be used. */
  configError: string | null
  /** Which env var the credential came from (never the value itself). */
  sourceVar: string | null
}

function parseServiceAccount(): SaParse {
  const rawJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON
  const b64 = process.env.GSC_SERVICE_ACCOUNT_B64
  if (!rawJson && !b64) return { sa: null, configError: null, sourceVar: null }

  let text: string | null = null
  let sourceVar: string
  if (rawJson) {
    sourceVar = "GOOGLE_SERVICE_ACCOUNT_JSON"
    text = rawJson
  } else {
    sourceVar = "GSC_SERVICE_ACCOUNT_B64"
    try {
      text = Buffer.from(b64 as string, "base64").toString("utf-8")
    } catch {
      return { sa: null, configError: `${sourceVar} is set but is not valid base64`, sourceVar }
    }
  }
  if (text) text = text.trim().replace(/^﻿/, "")

  // First parse as-is (handles compact AND pretty-printed JSON with standard
  // \n escapes — Google's key files are valid JSON). Second chance only when
  // that fails: some secret stores turn the private_key's \n escapes into real
  // newlines, which JSON.parse rejects as control characters; re-escape them.
  let json: { type?: string; client_email?: string; private_key?: string }
  try {
    json = JSON.parse(text) as typeof json
  } catch (first) {
    try {
      json = JSON.parse((text as string).replace(/\n/g, "\\n")) as typeof json
    } catch {
      const msg = first instanceof Error ? first.message : "unknown parse error"
      return { sa: null, configError: `${sourceVar} is set but is not valid JSON (${msg}) — re-paste the full service-account key`, sourceVar }
    }
  }
  if (json.type && json.type !== "service_account") {
    return { sa: null, configError: `${sourceVar} parsed but is a "${json.type}" credential, not a service_account key`, sourceVar }
  }
  if (!json.client_email || !json.private_key) {
    return { sa: null, configError: `${sourceVar} parsed but is missing ${!json.client_email ? "client_email" : "private_key"} — re-download the JSON key from Google Cloud → IAM → Service Accounts → Keys`, sourceVar }
  }
  return { sa: { client_email: json.client_email, private_key: json.private_key }, configError: null, sourceVar }
}

let saParsed: SaParse | undefined

/** Parse the service-account credential. GOOGLE_SERVICE_ACCOUNT_JSON (raw JSON)
 * takes priority; GSC_SERVICE_ACCOUNT_B64 (base64 JSON) is the legacy fallback.
 * Null when absent/invalid — use serviceAccountConfigError() to distinguish. */
export function serviceAccount(): ServiceAccount | null {
  if (saParsed === undefined) saParsed = parseServiceAccount()
  return saParsed.sa
}

/** Why the configured credential is unusable (null = configured fine or absent). */
export function serviceAccountConfigError(): string | null {
  if (saParsed === undefined) saParsed = parseServiceAccount()
  return saParsed.configError
}

/** Which env var provided the credential (never the value). Diagnostics only. */
export function serviceAccountSource(): string | null {
  if (saParsed === undefined) saParsed = parseServiceAccount()
  return saParsed.sourceVar
}

/** Test-only: force re-parse after mutating env vars in a test. */
export function resetServiceAccountCacheForTests(): void {
  saParsed = undefined
}

/** Build an RS256 JWT for the Google token endpoint (exported for tests). */
export function buildJwt(
  sa: ServiceAccount,
  scope: string,
  aud: string,
  iat: number,
  exp: number
): string {
  const header = { alg: "RS256", typ: "JWT" }
  const claims = { iss: sa.client_email, scope, aud, iat, exp }
  const unsigned = `${Buffer.from(JSON.stringify(header)).toString("base64url")}.${Buffer.from(
    JSON.stringify(claims)
  ).toString("base64url")}`
  const sig = crypto.createSign("RSA-SHA256").update(unsigned).sign(sa.private_key, "base64url")
  return `${unsigned}.${sig}`
}

let saToken: { token: string; exp: number } | null = null

async function saAccessToken(): Promise<
  { ok: true; token: string } | { ok: false; state: GscState }
> {
  const sa = serviceAccount()
  if (!sa) return { ok: false, state: { status: "not_configured" } }
  const now = Math.floor(Date.now() / 1000)
  if (saToken && saToken.exp - 60 > now) return { ok: true, token: saToken.token }
  const jwt = buildJwt(sa, GSC_SCOPE, TOKEN_ENDPOINT, now, now + 3600)
  try {
    const res = await fetch(TOKEN_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: jwt,
      }),
    })
    const json = (await res.json()) as {
      access_token?: string
      expires_in?: number
      error_description?: string
    }
    if (!res.ok || !json.access_token) {
      return {
        ok: false,
        state: {
          status: "error",
          reason: json.error_description ?? `Google token endpoint HTTP ${res.status}`,
        },
      }
    }
    saToken = { token: json.access_token, exp: now + (json.expires_in ?? 3600) }
    return { ok: true, token: saToken.token }
  } catch {
    return {
      ok: false,
      state: { status: "error", reason: "network error contacting Google (service account)" },
    }
  }
}

export function gscConfigured(): boolean {
  return oauthConfigured() || Boolean(serviceAccount())
}

export async function getAccessToken(): Promise<
  { ok: true; token: string } | { ok: false; state: GscState }
> {
  if (!gscConfigured()) return { ok: false, state: { status: "not_configured" } }

  // service-account path — no Supabase dependency, token minted per instance
  if (serviceAccount()) return saAccessToken()

  const creds = await oauthCredentials()
  if (!creds) return { ok: false, state: { status: "not_configured" } }

  const rec = await getGscToken()
  if (!rec?.refresh_token) return { ok: false, state: { status: "not_connected" } }

  const body = new URLSearchParams({
    client_id: creds.clientId,
    client_secret: creds.clientSecret,
    refresh_token: rec.refresh_token,
    grant_type: "refresh_token",
  })
  try {
    const res = await fetch(TOKEN_ENDPOINT, { method: "POST", body, headers: { "content-type": "application/x-www-form-urlencoded" } })
    if (!res.ok) {
      const t = await res.text()
      if (t.includes("invalid_grant")) {
        await clearGscToken() // owner revoked access — flip UI back to "connect"
        return { ok: false, state: { status: "not_connected" } }
      }
      return { ok: false, state: { status: "error", reason: `Google token endpoint HTTP ${res.status}` } }
    }
    const json = (await res.json()) as { access_token?: string }
    if (!json.access_token) return { ok: false, state: { status: "error", reason: "token response had no access_token" } }
    return { ok: true, token: json.access_token }
  } catch {
    return { ok: false, state: { status: "error", reason: "network error contacting Google" } }
  }
}

/** Build the consent URL the admin is redirected to. `state` must be echoed in the callback. */
export async function buildAuthUrl(redirectUri: string, state: string, fullAccess = false): Promise<string | null> {
  const creds = await oauthCredentials()
  if (!creds) return null
  const params = new URLSearchParams({
    client_id: creds.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: fullAccess ? GSC_SCOPE_FULL : GSC_SCOPE,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  })
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`
}

export async function exchangeCode(
  code: string,
  redirectUri: string
): Promise<{ ok: true; refreshToken: string } | { ok: false; reason: string }> {
  const creds = await oauthCredentials()
  if (!creds) return { ok: false, reason: "Google OAuth client credentials are not configured" }
  const body = new URLSearchParams({
    code,
    client_id: creds.clientId,
    client_secret: creds.clientSecret,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
  })
  try {
    const res = await fetch(TOKEN_ENDPOINT, { method: "POST", body, headers: { "content-type": "application/x-www-form-urlencoded" } })
    const json = (await res.json()) as { refresh_token?: string; error_description?: string }
    if (!res.ok || !json.refresh_token) {
      return { ok: false, reason: json.error_description ?? `token exchange HTTP ${res.status}` }
    }
    return { ok: true, refreshToken: json.refresh_token }
  } catch {
    return { ok: false, reason: "network error during token exchange" }
  }
}

async function gscFetch(path: string, token: string, init?: RequestInit): Promise<{ ok: true; json: unknown } | { ok: false; status: number; reason: string }> {
  try {
    const res = await fetch(`${GSC_API}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${token}`, ...(init?.headers ?? {}) },
    })
    if (!res.ok) {
      let reason = `GSC HTTP ${res.status}`
      if (res.status === 403) reason = "Search Console API not enabled for this Google Cloud project, or no permission on the property"
      if (res.status === 401) reason = "Google rejected the access token"
      if (res.status === 429) reason = "GSC quota exceeded — try again later"
      return { ok: false, status: res.status, reason }
    }
    return { ok: true, json: await res.json() }
  } catch {
    return { ok: false, status: 0, reason: "network error contacting Google Search Console" }
  }
}

function pickProperty(sites: { siteUrl: string; permissionLevel: string }[], origin: string): { siteUrl: string; permissionLevel: string } | null {
  const host = new URL(origin).hostname
  // prefer exact URL property, then domain property, then any with full permission
  const exact = sites.find((s) => s.siteUrl.replace(/\/$/, "") === origin.replace(/\/$/, ""))
  if (exact) return exact
  const domain = sites.find((s) => s.siteUrl === `sc-domain:${host}`)
  if (domain) return domain
  const usable = sites.filter((s) => s.permissionLevel === "siteOwner" || s.permissionLevel === "siteFullUser")
  return usable[0] ?? sites[0] ?? null
}

export function invalidateCache(): void {
  cache.clear()
}

export async function fetchSnapshot(origin: string, force = false): Promise<GscSnapshot | GscState> {
  if (!force) {
    const hit = cache.get(origin)
    if (hit && Date.now() - hit.at < CACHE_TTL) return hit.data
  }

  const auth = await getAccessToken()
  if (!auth.ok) return auth.state
  const token = auth.token

  const sitesRes = await gscFetch("/sites", token)
  if (!sitesRes.ok) return { status: "error", reason: sitesRes.reason }
  const siteEntries =
    ((sitesRes.json as { siteEntry?: { siteUrl: string; permissionLevel: string }[] }).siteEntry ?? [])
  if (siteEntries.length === 0) {
    const sa = serviceAccount()
    if (sa) {
      return {
        status: "error",
        reason:
          `Google accepted the service account (${sa.client_email}) but it has no Search Console properties. ` +
          `Fix: GSC → Settings → Users and permissions → Add user → paste this email with Owner permission, then refresh.`,
      }
    }
    return { status: "not_connected" }
  }

  const prop = pickProperty(siteEntries, origin)
  if (!prop) return { status: "not_connected" }

  const rangeDays = 28
  const end = new Date()
  const start = new Date(end.getTime() - rangeDays * 86_400_000)
  const fmt = (d: Date) => d.toISOString().slice(0, 10)

  const query = async (dimensions: string[]) => {
    const res = await gscFetch(
      `/sites/${encodeURIComponent(prop.siteUrl)}/searchAnalytics/query`,
      token,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          startDate: fmt(start),
          endDate: fmt(end),
          dimensions,
          rowLimit: 25,
        }),
      }
    )
    if (!res.ok) return { error: res.reason as string, rows: null }
    const rows = ((res.json as { rows?: GscRow[] }).rows ?? []) as GscRow[]
    return { error: null as string | null, rows }
  }
  type GscRow = { keys: string[]; clicks: number; impressions: number; ctr: number; position: number }

  const [qRes, pRes] = await Promise.all([query(["query"]), query(["page"])])

  // sitemaps for the property
  const sitemapsRes = await gscFetch(`/sites/${encodeURIComponent(prop.siteUrl)}/sitemaps`, token)
  const sitemaps = sitemapsRes.ok
    ? ((sitemapsRes.json as { sitemap?: { path: string; lastSubmitted?: string; isPending?: boolean; errors?: number; warnings?: number }[] }).sitemap ?? []).map((s) => ({
        path: s.path,
        lastSubmitted: s.lastSubmitted ?? null,
        isPending: !!s.isPending,
        errors: s.errors ?? 0,
        warnings: s.warnings ?? 0,
      }))
    : []
  const sitemapError = sitemapsRes.ok ? null : sitemapsRes.reason

  // homepage URL inspection (real indexing status; quota is limited so 1 URL only)
  let homepageInspection: GscSnapshot["homepageInspection"] = null
  let inspectionNote: string | null = null
  if (prop.siteUrl.startsWith("http")) {
    const insp = await gscFetch(`/sites/${encodeURIComponent(prop.siteUrl)}/urlInspection/index:inspect`, token, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ inspectionUrl: `${origin}/`, languageCode: "en" }),
    })
    if (insp.ok) {
      const result = (insp.json as {
        inspectionResult?: {
          indexStatusResult?: {
            coverageState?: string
            indexingState?: string
            robotsTxtState?: string
            canonicalUrl?: string
            verdict?: string
          }
        }
      }).inspectionResult?.indexStatusResult
      homepageInspection = result
        ? {
            coverageState: result.coverageState ?? null,
            indexingState: result.indexingState ?? null,
            robotsTxtState: result.robotsTxtState ?? null,
            canonicalUrl: result.canonicalUrl ?? null,
            verdict: result.verdict ?? null,
          }
        : null
      if (!result) inspectionNote = "URL inspection returned no index-status result for this property"
    } else if (insp.status === 403 || insp.status === 404) {
      inspectionNote = "URL Inspection API unavailable for this property (needs API access or a URL-property)"
    } else {
      inspectionNote = `URL inspection failed: ${insp.reason}`
    }
  } else {
    inspectionNote = "URL inspection requires a URL-prefix property (current property is sc-domain)"
  }

  const zeroData = qRes.rows === null ? null : qRes.rows.length === 0 && (pRes.rows?.length ?? 0) === 0
  const totalsRows = pRes.rows ?? []
  const totals = totalsRows.length
    ? {
        clicks: totalsRows.reduce((a, r) => a + r.clicks, 0),
        impressions: totalsRows.reduce((a, r) => a + r.impressions, 0),
        ctr: 0,
        position: 0,
      }
    : null
  if (totals) {
    totals.ctr = totals.impressions > 0 ? totals.clicks / totals.impressions : 0
    totals.position =
      totalsRows.reduce((a, r) => a + r.position * r.impressions, 0) / Math.max(1, totals.impressions)
  }

  const snapshot: GscSnapshot = {
    property: prop.siteUrl,
    propertyKind: prop.siteUrl.startsWith("sc-domain:") ? "sc-domain" : "url",
    permissionLevel: prop.permissionLevel,
    fetchedAt: new Date().toISOString(),
    rangeDays,
    totals,
    zeroNote:
      qRes.error || pRes.error
        ? null
        : zeroData
          ? "Google returned no rows for this period — either genuinely zero search traffic, or the property was verified less than a few days ago (GSC data has a 2–3 day delay)."
          : null,
    topQueries: qRes.rows ?? [],
    topPages: pRes.rows ?? [],
    sitemaps,
    homepageInspection,
    inspectionNote: [inspectionNote, qRes.error ? `query failed: ${qRes.error}` : null, sitemapError ? `sitemaps failed: ${sitemapError}` : null]
      .filter(Boolean)
      .join("; ") || null,
  }

  cache.set(origin, { at: Date.now(), data: snapshot })
  return snapshot
}

// ---------- property discovery (real site list, both property kinds) ----------

export async function listSites(): Promise<
  { ok: true; sites: { siteUrl: string; permissionLevel: string; kind: "sc-domain" | "url" }[] } | { ok: false; state: GscState }
> {
  const auth = await getAccessToken()
  if (!auth.ok) return { ok: false, state: auth.state }
  const res = await gscFetch("/sites", auth.token)
  if (!res.ok) return { ok: false, state: { status: "error", reason: res.reason } }
  const entries =
    ((res.json as { siteEntry?: { siteUrl: string; permissionLevel: string }[] }).siteEntry ?? []).map((s) => ({
      siteUrl: s.siteUrl,
      permissionLevel: s.permissionLevel,
      kind: (s.siteUrl.startsWith("sc-domain:") ? "sc-domain" : "url") as "sc-domain" | "url",
    }))
  return { ok: true, sites: entries }
}

/**
 * Search Analytics report with the FULL manual criteria surface (spec
 * Part 6). `totals` come from `aggregationType==="auto"` when Google
 * returns dataTotal — we never average rows and label the result a total.
 * startRow/rowLimit give API-consistent pagination.
 */
export interface ReportCriteria {
  property: string
  startDate: string
  endDate: string
  dimensions: string[] // page | query | date | country | device (subset)
  searchType: "web" | "image" | "video" | "news"
  rowLimit: number
  startRow: number
  country?: string
  device?: string
  pageFilter?: string
  queryFilter?: string
  compareStartDate?: string
  compareEndDate?: string
}

export interface ReportResponse {
  property: string
  startDate: string
  endDate: string
  compared: boolean
  searchType: string
  dimensions: string[]
  rows: { keys: string[]; clicks: number; impressions: number; ctr: number; position: number }[]
  totals: { clicks: number; impressions: number; ctr: number; position: number } | null
  totalsBasis: "api-dataTotal" | "impressions-weighted-rows" | null
  compareTotals: { clicks: number; impressions: number; ctr: number; position: number } | null
  rowCount: number
  startRow: number
  fetchedAt: string
  notes: string[]
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const DIMENSIONS = ["page", "query", "date", "country", "device"] as const

export function validateCriteria(c: Partial<ReportCriteria>): { ok: true; value: ReportCriteria } | { ok: false; errors: string[] } {
  const errors: string[] = []
  if (!c.property || typeof c.property !== "string") errors.push("property is required (from the property selector)")
  if (!ISO_DATE.test(c.startDate ?? "") || !ISO_DATE.test(c.endDate ?? "")) errors.push("startDate/endDate must be YYYY-MM-DD")
  const dims = Array.isArray(c.dimensions) ? c.dimensions.filter((d) => (DIMENSIONS as readonly string[]).includes(d)) : []
  if (dims.length === 0) errors.push("dimensions must include at least one of page|query|date|country|device")
  if (dims.length > 3) errors.push("Google allows at most 3 dimensions per query")
  const rowLimit = Math.min(1000, Math.max(1, Number(c.rowLimit ?? 100) || 100))
  const startRow = Math.max(0, Number(c.startRow ?? 0) || 0)
  const searchType = (["web", "image", "video", "news"] as const).includes(c.searchType as never) ? (c.searchType as ReportCriteria["searchType"]) : "web"
  const days = ISO_DATE.test(c.startDate ?? "") && ISO_DATE.test(c.endDate ?? "")
    ? Math.round((new Date(c.endDate!).getTime() - new Date(c.startDate!).getTime()) / 86_400_000)
    : 0
  if (days < 0) errors.push("endDate must be on or after startDate")
  if (days > 16 * 30) errors.push("range exceeds the ~16 months Search Console stores")
  if (errors.length) return { ok: false, errors }

  return {
    ok: true,
    value: {
      property: c.property!,
      startDate: c.startDate!,
      endDate: c.endDate!,
      dimensions: dims as ReportCriteria["dimensions"],
      searchType,
      rowLimit,
      startRow,
      country: c.country || undefined,
      device: c.device || undefined,
      pageFilter: c.pageFilter || undefined,
      queryFilter: c.queryFilter || undefined,
      compareStartDate: ISO_DATE.test(c.compareStartDate ?? "") ? c.compareStartDate : undefined,
      compareEndDate: ISO_DATE.test(c.compareEndDate ?? "") ? c.compareEndDate : undefined,
    },
  }
}

function dimensionFilters(c: ReportCriteria) {
  const filters: unknown[] = []
  if (c.pageFilter)
    filters.push({ dimension: "page", expression: c.pageFilter, operator: c.pageFilter.includes("*") ? "includingRegex" : "equals" })
  if (c.queryFilter)
    filters.push({ dimension: "query", expression: c.queryFilter, operator: "includingRegex" })
  if (c.country && /^[A-Za-z]{2}$/.test(c.country))
    filters.push({ dimension: "country", expression: c.country.toUpperCase(), operator: "equals" })
  if (c.device && ["desktop", "mobile", "tablet"].includes(c.device.toLowerCase()))
    filters.push({ dimension: "device", expression: c.device.toLowerCase(), operator: "equals" })
  return filters
}

function weightedTotals(rows: ReportResponse["rows"]) {
  if (rows.length === 0) return null
  const clicks = rows.reduce((a, r) => a + r.clicks, 0)
  const impressions = rows.reduce((a, r) => a + r.impressions, 0)
  return {
    clicks,
    impressions,
    ctr: impressions > 0 ? clicks / impressions : 0,
    position: rows.reduce((a, r) => a + r.position * r.impressions, 0) / Math.max(1, impressions),
  }
}

async function runAnalyticsQuery(
  token: string,
  property: string,
  body: Record<string, unknown>
): Promise<{ ok: true; rows: ReportResponse["rows"]; apiTotal: ReportResponse["totals"] | null } | { ok: false; reason: string; status: number }> {
  const res = await gscFetch(`/sites/${encodeURIComponent(property)}/searchAnalytics/query`, token, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })
  if (!res.ok) return { ok: false, reason: res.reason, status: res.status }
  const json = res.json as {
    rows?: { keys: string[]; clicks: number; impressions: number; ctr: number; position: number }[]
    responseAggregationType?: string
    dataTotal?: { clicks: number; impressions: number; ctr: number; position: number }[]
  }
  const rows = json.rows ?? []
  const apiTotal =
    json.responseAggregationType === "byPage" ? null : (json.dataTotal?.[0] ?? null)
  return { ok: true, rows, apiTotal: apiTotal ? { ...apiTotal, ctr: apiTotal.impressions > 0 ? apiTotal.clicks / apiTotal.impressions : 0 } : null }
}

export async function fetchReport(c: ReportCriteria): Promise<{ ok: true; report: ReportResponse } | { ok: false; state: GscState }> {
  const auth = await getAccessToken()
  if (!auth.ok) return { ok: false, state: auth.state }
  const notes: string[] = []
  const baseBody: Record<string, unknown> = {
    startDate: c.startDate,
    endDate: c.endDate,
    dimensions: c.dimensions,
    searchType: c.searchType,
    rowLimit: c.rowLimit,
    startRow: c.startRow,
  }
  const filters = dimensionFilters(c)
  if (filters.length > 0) baseBody.dimensionFilterGroups = [{ groupType: "and", filters }]

  const main = await runAnalyticsQuery(auth.token, c.property, baseBody)
  if (!main.ok) return { ok: false, state: { status: "error", reason: main.reason } }

  let totals = main.apiTotal
  let totalsBasis: ReportResponse["totalsBasis"] = main.apiTotal ? "api-dataTotal" : null
  if (!totals && main.rows.length > 0) {
    totals = weightedTotals(main.rows)
    totalsBasis = "impressions-weighted-rows"
    notes.push(
      "Google did not return API-level totals for this grouping — the totals above are impressions-weighted aggregations of the RETURNED rows only (limited by rowLimit/pagination), not the whole property."
    )
  }
  if (main.rows.length === c.rowLimit) notes.push(`rowLimit reached (${c.rowLimit}) — raise startRow to page through more rows.`)

  let compareTotals: ReportResponse["compareTotals"] = null
  if (c.compareStartDate && c.compareEndDate) {
    const cmp = await runAnalyticsQuery(auth.token, c.property, {
      startDate: c.compareStartDate,
      endDate: c.compareEndDate,
      dimensions: c.dimensions,
      searchType: c.searchType,
      rowLimit: 25000,
    })
    if (cmp.ok) {
      compareTotals = cmp.apiTotal ?? weightedTotals(cmp.rows)
    } else {
      notes.push(`comparison period failed: ${cmp.reason}`)
    }
  }

  return {
    ok: true,
    report: {
      property: c.property,
      startDate: c.startDate,
      endDate: c.endDate,
      compared: Boolean(c.compareStartDate && c.compareEndDate),
      searchType: c.searchType,
      dimensions: c.dimensions,
      rows: main.rows,
      totals,
      totalsBasis,
      compareTotals,
      rowCount: main.rows.length,
      startRow: c.startRow,
      fetchedAt: new Date().toISOString(),
      notes,
    },
  }
}

// ---------- URL inspection (batch, quota-aware) ----------

export interface InspectionResult {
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
      referringRobotsTxtUrls: string[] | null
      crawledAs: string | null
    } | null
  }
}

/** One real URL Inspection API call. The caller throttles batches. */
export async function inspectUrl(token: string, property: string, inspectionUrl: string): Promise<InspectionResult> {
  const res = await gscFetch(`/sites/${encodeURIComponent(property)}/urlInspection/index:inspect`, token, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ inspectionUrl, languageCode: "en" }),
  })
  if (!res.ok) return { url: inspectionUrl, ok: false, reason: res.reason }
  const json = res.json as {
    inspectionResult?: {
      indexStatusResult?: Record<string, unknown>
      sitemap?: { sitemaps: string[] }
    }
  }
  const idx = (json.inspectionResult?.indexStatusResult ?? null) as
    | (NonNullable<InspectionResult["result"]>["indexStatusResult"] & Record<string, unknown>)
    | null
  if (!json.inspectionResult) return { url: inspectionUrl, ok: false, reason: "Google returned no inspection result" }
  const sitemaps = json.inspectionResult.sitemap?.sitemaps ?? null
  return {
    url: inspectionUrl,
    ok: true,
    result: {
      indexStatusResult: idx
        ? {
            verdict: (idx.verdict as string) ?? null,
            coverageState: (idx.coverageState as string) ?? null,
            robotsTxtState: (idx.robotsTxtState as string) ?? null,
            indexingState: (idx.indexingState as string) ?? null,
            canonicalUrl: (idx.canonicalUrl as string) ?? null,
            userCanonical: (idx.userCanonical as string) ?? null,
            sitemap: sitemaps,
            referringRobotsTxtUrls: (idx.referringRobotsTxtUrls as string[]) ?? null,
            crawledAs: (idx.crawledAs as string) ?? null,
          }
        : null,
    },
  }
}

// ---------- sitemaps (list + submit; submit needs the FULL webmasters scope) ----------

export async function listSitemaps(property: string): Promise<
  { ok: true; sitemaps: { path: string; lastSubmitted: string | null; isPending: boolean; errors: number; warnings: number; type: string }[] } | { ok: false; reason: string }
> {
  const auth = await getAccessToken()
  if (!auth.ok) return { ok: false, reason: auth.state.status === "error" ? auth.state.reason : auth.state.status }
  const res = await gscFetch(`/sites/${encodeURIComponent(property)}/sitemaps`, auth.token)
  if (!res.ok) return { ok: false, reason: res.reason }
  const list = (res.json as { sitemap?: Record<string, unknown>[] }).sitemap ?? []
  return {
    ok: true,
    sitemaps: list.map((s) => ({
      path: s.path as string,
      lastSubmitted: (s.lastSubmitted as string) ?? null,
      isPending: Boolean(s.isPending),
      errors: (s.errors as number) ?? 0,
      warnings: (s.warnings as number) ?? 0,
      type: (s.type as string) ?? "",
    })),
  }
}

export async function submitSitemap(
  property: string,
  feedpath: string
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const auth = await getAccessToken()
  if (!auth.ok) return { ok: false, reason: auth.state.status === "error" ? auth.state.reason : auth.state.status }
  const res = await gscFetch(`/sites/${encodeURIComponent(property)}/sitemaps/${encodeURIComponent(feedpath)}`, auth.token, {
    method: "PUT",
  })
  if (!res.ok) {
    const reason =
      res.status === 403
        ? "Google rejected the submission (403) — the connected OAuth grant lacks the full webmasters scope. Reconnect with write access from the Search Console panel."
        : res.reason
    return { ok: false, reason }
  }
  return { ok: true }
}

/**
 * Resolve the property to use: the admin-selected property (seo_settings
 * key `gsc_property`) when it is still in the authorized site list,
 * otherwise the automatic pick (exact URL property > domain property >
 * first usable). Returns Google's exact property string.
 */
export async function resolveProperty(origin: string): Promise<
  { ok: true; siteUrl: string; selected: boolean } | { ok: false; state: GscState }
> {
  const sitesRes = await listSites()
  if (!sitesRes.ok) return { ok: false, state: sitesRes.state }
  const sites = sitesRes.sites
  if (sites.length === 0) return { ok: false, state: { status: "not_connected" } }

  const { getSetting } = await import("./store")
  const selected = await getSetting("gsc_property")
  if (selected && sites.some((s) => s.siteUrl === selected)) {
    return { ok: true, siteUrl: selected, selected: true }
  }
  const prop = pickProperty(sites, origin)
  if (!prop) return { ok: false, state: { status: "not_connected" } }
  return { ok: true, siteUrl: prop.siteUrl, selected: false }
}
