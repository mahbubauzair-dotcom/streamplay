import { NextRequest, NextResponse } from "next/server"
import {
  adminConfigured,
  adminNotConfigured,
  adminUnauthorized,
  bearerTokenFrom,
  verifyAdminAccessToken,
} from "@/lib/admin-auth"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/admin/whoami — identity probe for the admin UI.
 *
 *   200 { email, role }         — valid admin session
 *   401 { configured }          — no/invalid Supabase access token
 *   503 { configured: false }   — Supabase auth not configured on deployment
 *
 * A valid Supabase user WITHOUT an admin_roles row gets 401 here (the gate
 * treats "signed in but not an admin" the same as "not signed in" for every
 * admin API). The login card uses the Supabase session + this route to
 * distinguish the two states honestly:
 *   - session exists + whoami 401 → "account lacks admin access" messaging.
 *   - no session → show the sign-in form.
 */
export async function GET(req: NextRequest) {
  if (!adminConfigured()) return adminNotConfigured()
  const token = bearerTokenFrom(req)
  if (!token) return adminUnauthorized()
  const identity = await verifyAdminAccessToken(token)
  if (!identity) return adminUnauthorized()
  return NextResponse.json(
    { email: identity.email, role: identity.role, configured: true },
    { headers: { "cache-control": "no-store" } }
  )
}
