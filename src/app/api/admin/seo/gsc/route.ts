import { NextRequest, NextResponse } from "next/server"
import {
  gscConfigured,
  oauthReady,
  serviceAccount,
  buildAuthUrl,
  getAccessToken,
  fetchSnapshot,
  invalidateCache,
  resolveProperty,
} from "@/lib/seo/gsc"
import { setGscToken, clearGscToken, saveGscSnapshot, getSetting, setSetting } from "@/lib/seo/store"
import { requireAdmin, requireSuperAdmin, selfOrigin } from "@/lib/admin-auth"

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
  const gate = await requireAdmin(req)
  if (!gate.ok) return gate.response

  if (!gscConfigured()) {
    return NextResponse.json({
      state: { status: "not_configured" },
      setupHint:
        "Either set GSC_SERVICE_ACCOUNT_B64 (base64 of a GCP service-account JSON key — its email must be added as an Owner on the Search Console property) or set GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET in Vercel (OAuth web client, redirect URI " +
        oauthRedirectUri(req) +
        "), then redeploy.",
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
  const gate = await requireSuperAdmin(req)
  if (!gate.ok) return gate.response
  const sa = serviceAccount()
  if (!(await oauthReady())) {
    return NextResponse.json(
      {
        error: sa
          ? "Service-account mode is active — OAuth consent flow is unavailable (and unnecessary). If the panel shows an error, add the service-account email as an Owner on the Search Console property."
          : "Google OAuth credentials not configured (env vars or super-admin settings)",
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
    return NextResponse.json(
      { error: "Google OAuth credentials not configured", configured: false },
      { status: 503 }
    )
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
  const gate = await requireSuperAdmin(req)
  if (!gate.ok) return gate.response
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
  const gate = await requireSuperAdmin(req)
  if (!gate.ok) return gate.response
  invalidateCache()
  const ok = await clearGscToken()
  return NextResponse.json({ ok, note: ok ? null : "Supabase unavailable — token row may remain" })
}
