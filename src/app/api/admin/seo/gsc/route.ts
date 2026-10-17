import { NextRequest, NextResponse } from "next/server"
import {
  gscReady,
  oauthClient,
  serviceAccount,
  serviceAccountConfigError,
  serviceAccountSource,
  buildAuthUrl,
  getAccessToken,
  fetchSnapshot,
  invalidateCache,
  resolveProperty,
} from "@/lib/seo/gsc"
import { setGscToken, clearGscToken, saveGscSnapshot, getSetting, setSetting } from "@/lib/seo/store"
import { verifyAdmin, adminAuthzError, selfOrigin } from "@/lib/admin-auth"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60 // literal required by Next segment config; Hobby cap

/**
 * GET    /api/admin/seo/gsc            — connection status + (cached) snapshot
 *                                        (+ resolved property)
 * POST   /api/admin/seo/gsc            — start OAuth: returns the consent URL,
 *                                        sets a short-lived state cookie.
 *                                        Body {fullAccess:true} requests the
 *                                        FULL webmasters scope (needed only
 *                                        for sitemap submission) — always an
 *                                        explicit owner action.
 * PUT    /api/admin/seo/gsc            — select the property to use
 *                                        (body {property}; validated against
 *                                        the authorized site list)
 * DELETE /api/admin/seo/gsc            — disconnect (delete stored token)
 */

function oauthRedirectUri(req: NextRequest): string {
  const origin = selfOrigin(req) ?? new URL(req.url).origin
  return `${origin}/api/admin/seo/gsc/callback`
}

export async function GET(req: NextRequest) {
  const authz = await verifyAdmin(req)
  if (!authz.ok) return adminAuthzError(authz)

  if (!(await gscReady())) {
    // Distinguish a genuinely absent credential from one that is set but broken
    // (invalid JSON / missing fields) — the connection test must show the real
    // reason, never a fake "connected".
    const cfgErr = serviceAccountConfigError()
    if (cfgErr) {
      return NextResponse.json({
        state: { status: "error", reason: cfgErr },
        setupHint:
          `Fix: correct the ${serviceAccountSource()} secret in Vercel (raw JSON key, no quotes), then redeploy. ` +
          `After any env change a NEW deployment is required — existing deployments keep old values.`,
      })
    }
    return NextResponse.json({
      state: { status: "not_configured" },
      setupHint:
        "Set GOOGLE_SERVICE_ACCOUNT_JSON in Vercel to the raw GCP service-account JSON key (its email must be added in Search Console → Settings → Users and permissions with at least Full permission), " +
        "or paste your own GOOGLE_OAUTH_CLIENT_ID / SECRET in SEO Center → Settings (or set the same-named env vars, OAuth web client, redirect URI " +
        oauthRedirectUri(req) +
        "). Env changes require a redeploy; Settings-tab keys apply immediately.",
    })
  }

  const origin = selfOrigin(req)
  if (!origin) return NextResponse.json({ error: "could not resolve origin" }, { status: 400 })

  const authProbe = await getAccessToken()
  if (!authProbe.ok) return NextResponse.json({ state: authProbe.state })

  const prop = await resolveProperty(origin)
  const selectedProperty = prop.ok ? prop.siteUrl : null

  const snapshot = await fetchSnapshot(origin)
  if ("status" in snapshot) return NextResponse.json({ state: snapshot, selectedProperty })
  await saveGscSnapshot(origin, snapshot.property, snapshot)
  return NextResponse.json({ state: { status: "connected" }, snapshot, selectedProperty })
}

export async function POST(req: NextRequest) {
  // OAuth connect stores a Google refresh token — credential management, super admin only.
  const authz = await verifyAdmin(req, "super_admin")
  if (!authz.ok) return adminAuthzError(authz)
  const oc = await oauthClient()
  if (!oc) {
    const sa = serviceAccount()
    return NextResponse.json(
      {
        error: sa
          ? "Service-account mode is active — OAuth consent flow is unavailable (and unnecessary). If the panel shows an error, add the service-account email as an Owner on the Search Console property."
          : "Google OAuth client not configured — add your client ID and secret in SEO Center → Settings (super admin)",
        configured: false,
      },
      { status: 503 }
    )
  }

  // fullAccess is an explicit owner action (needed only for sitemap submission)
  let fullAccess = false
  try {
    const b = (await req.json()) as { fullAccess?: boolean }
    fullAccess = b?.fullAccess === true
  } catch {
    /* body optional */
  }

  const state = crypto.randomUUID()
  const authUrl = await buildAuthUrl(oauthRedirectUri(req), state, fullAccess)
  if (!authUrl) {
    return NextResponse.json({ error: "Google OAuth client not configured", configured: false }, { status: 503 })
  }
  const res = NextResponse.json({ authUrl, fullAccess })
  res.cookies.set("sp-seo-oauth-state", state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 600,
    path: "/",
  })
  return res
}

/** PUT — select the property used by reports/inspections/sitemaps. */
export async function PUT(req: NextRequest) {
  const authz = await verifyAdmin(req)
  if (!authz.ok) return adminAuthzError(authz)
  let body: { property?: string }
  try {
    body = (await req.json()) as typeof body
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 })
  }
  const property = (body.property ?? "").trim()
  if (!property) return NextResponse.json({ error: "property required" }, { status: 400 })
  const ok = await setSetting("gsc_property", property)
  if (!ok) return NextResponse.json({ error: "settings storage unavailable — run supabase/schema-seo-metadata.sql first" }, { status: 503 })
  invalidateCache()
  return NextResponse.json({ ok: true, property })
}

export async function DELETE(req: NextRequest) {
  // Disconnect removes the stored Google refresh token — super admin only.
  const authz = await verifyAdmin(req, "super_admin")
  if (!authz.ok) return adminAuthzError(authz)
  invalidateCache()
  const ok = await clearGscToken()
  return NextResponse.json({ ok, note: ok ? null : "Supabase unavailable — token row may remain" })
}
