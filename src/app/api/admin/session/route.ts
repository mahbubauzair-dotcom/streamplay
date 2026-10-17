import { NextRequest, NextResponse } from "next/server"
import { verifyAdmin, adminAuthzError } from "@/lib/admin-auth"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/admin/session — server-verified admin session probe.
 * Carries the caller's Supabase access token; returns the verified role or
 * 401 (unauthenticated) / 403 (authenticated but no admin role) / 503
 * (admin auth not configured on this deployment). The client NEVER
 * self-declares a role — this endpoint is the single source of truth.
 */
export async function GET(req: NextRequest) {
  const authz = await verifyAdmin(req, "admin")
  if (!authz.ok) return adminAuthzError(authz)
  return NextResponse.json({
    role: authz.identity.role,
    email: authz.identity.email,
    userId: authz.identity.userId,
  })
}
