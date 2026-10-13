import { NextRequest, NextResponse } from "next/server"
import { exchangeCode, invalidateCache } from "@/lib/seo/gsc"
import { setGscToken } from "@/lib/seo/store"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60 // literal required by Next segment config; Hobby cap

/**
 * GET /api/admin/seo/gsc/callback — Google redirects here after consent.
 * Verifies the state cookie (CSRF), exchanges the code for a refresh token
 * (stored server-side in Supabase only), then bounces the admin back to the
 * panel with a result flag in the hash fragment (#/admin/seo?gsc=ok|error).
 */

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams
  const code = sp.get("code")
  const state = sp.get("state")
  const err = sp.get("error")
  const panel = `${new URL(req.url).origin}/#/admin/seo`

  if (err) return NextResponse.redirect(`${panel}?gsc=denied`)
  if (!code || !state) return NextResponse.redirect(`${panel}?gsc=error&reason=missing_params`)

  const cookieState = req.cookies.get("sp-seo-oauth-state")?.value
  const res = NextResponse.redirect(`${panel}?gsc=exchanging`)
  res.cookies.delete("sp-seo-oauth-state")

  if (!cookieState || cookieState !== state) {
    return NextResponse.redirect(`${panel}?gsc=error&reason=state_mismatch`)
  }

  const exchange = await exchangeCode(code, `${new URL(req.url).origin}/api/admin/seo/gsc/callback`)
  if (!exchange.ok) {
    invalidateCache()
    return NextResponse.redirect(`${panel}?gsc=error&reason=${encodeURIComponent(exchange.reason.slice(0, 120))}`)
  }

  const stored = await setGscToken(exchange.refreshToken)
  invalidateCache()
  if (!stored) {
    return NextResponse.redirect(`${panel}?gsc=error&reason=could_not_store_token`)
  }
  return NextResponse.redirect(`${panel}?gsc=ok`)
}
