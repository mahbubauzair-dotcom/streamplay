import { NextRequest, NextResponse } from "next/server"
import {
  gscConfigured,
  oauthConfigured,
  serviceAccount,
  buildAuthUrl,
  getAccessToken,
  fetchSnapshot,
  invalidateCache,
} from "@/lib/seo/gsc"
import { setGscToken, clearGscToken, saveGscSnapshot } from "@/lib/seo/store"
import { adminTokenOk, adminUnauthorized, selfOrigin } from "@/lib/admin-auth"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60 // literal required by Next segment config; Hobby cap

/**
 * GET    /api/admin/seo/gsc            — connection status + (cached) snapshot
 * POST   /api/admin/seo/gsc            — start OAuth: returns the consent URL,
 *                                        sets a short-lived state cookie
 * DELETE /api/admin/seo/gsc            — disconnect (delete stored token)
 */

function oauthRedirectUri(req: NextRequest): string {
  const origin = selfOrigin(req) ?? new URL(req.url).origin
  return `${origin}/api/admin/seo/gsc/callback`
}

export async function GET(req: NextRequest) {
  if (!adminTokenOk(req)) return adminUnauthorized()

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

  const snapshot = await fetchSnapshot(origin)
  if ("status" in snapshot) return NextResponse.json({ state: snapshot })
  await saveGscSnapshot(origin, snapshot.property, snapshot)
  return NextResponse.json({ state: { status: "connected" }, snapshot })
}

export async function POST(req: NextRequest) {
  if (!adminTokenOk(req)) return adminUnauthorized()
  if (!oauthConfigured()) {
    const sa = serviceAccount()
    return NextResponse.json(
      {
        error: sa
          ? "Service-account mode is active — OAuth consent flow is unavailable (and unnecessary). If the panel shows an error, add the service-account email as an Owner on the Search Console property."
          : "Google OAuth env vars not configured",
        configured: false,
      },
      { status: 503 }
    )
  }

  const state = crypto.randomUUID()
  const authUrl = buildAuthUrl(oauthRedirectUri(req), state)
  const res = NextResponse.json({ authUrl })
  res.cookies.set("sp-seo-oauth-state", state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 600,
    path: "/",
  })
  return res
}

export async function DELETE(req: NextRequest) {
  if (!adminTokenOk(req)) return adminUnauthorized()
  invalidateCache()
  const ok = await clearGscToken()
  return NextResponse.json({ ok, note: ok ? null : "Supabase unavailable — token row may remain" })
}
