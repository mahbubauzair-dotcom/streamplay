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
import { getGscToken, clearGscToken } from "./store"

const GSC_API = "https://searchconsole.googleapis.com/webmasters/v3"
const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token"
export const GSC_SCOPE = "https://www.googleapis.com/auth/webmasters.readonly"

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

// ---------- service account (JWT bearer) support ----------

export interface ServiceAccount {
  client_email: string
  private_key: string
}

let saCache: ServiceAccount | null | undefined

/** Parse GSC_SERVICE_ACCOUNT_B64 (base64 of the GCP key JSON). Null when absent/invalid. */
export function serviceAccount(): ServiceAccount | null {
  if (saCache !== undefined) return saCache
  const b64 = process.env.GSC_SERVICE_ACCOUNT_B64
  if (!b64) {
    saCache = null
    return null
  }
  try {
    const json = JSON.parse(Buffer.from(b64, "base64").toString("utf-8")) as {
      client_email?: string
      private_key?: string
    }
    saCache =
      json.client_email && json.private_key
        ? { client_email: json.client_email, private_key: json.private_key }
        : null
  } catch {
    saCache = null
  }
  return saCache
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

  const rec = await getGscToken()
  if (!rec?.refresh_token) return { ok: false, state: { status: "not_connected" } }

  const body = new URLSearchParams({
    client_id: process.env.GOOGLE_OAUTH_CLIENT_ID as string,
    client_secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET as string,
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
export function buildAuthUrl(redirectUri: string, state: string): string {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_OAUTH_CLIENT_ID as string,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: GSC_SCOPE,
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
  const body = new URLSearchParams({
    code,
    client_id: process.env.GOOGLE_OAUTH_CLIENT_ID as string,
    client_secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET as string,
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

  const zeroData = qRes.rows === null ? null : qRes.rows.length === 0 && pRes.rows.length === 0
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
