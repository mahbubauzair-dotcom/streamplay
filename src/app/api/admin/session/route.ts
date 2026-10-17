import { NextRequest, NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/admin/session — server-verified admin session probe.
 * Carries the caller's Supabase access token; returns the verified role or
 * 401 (unauthenticated or no admin_roles row) / 503 (admin auth not
 * configured on this deployment). The client NEVER self-declares a role —
 * this endpoint is the single source of truth for the legacy admin client
 * helper (src/lib/auth/admin-client.ts, used by the SEO shared panels).
 * /api/admin/whoami is the richer probe for the Bootstrap shell.
 */
export async function GET(req: NextRequest) {
  const gate = await requireAdmin(req)
  if (!gate.ok) return gate.response
  return NextResponse.json(
    {
      role: gate.identity.role,
      email: gate.identity.email,
      userId: gate.identity.userId,
    },
    { headers: { "cache-control": "no-store" } }
  )
}
