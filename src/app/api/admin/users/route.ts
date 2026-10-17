import { NextRequest, NextResponse } from "next/server"
import { requireSuperAdmin } from "@/lib/admin-auth"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/admin/users — admin roster for "Admins & Access" (super admin only).
 *
 * With SUPABASE_SERVICE_ROLE_KEY: the real admin_roles rows joined with
 * Supabase Auth accounts (id, email, role, granted_at) via the auth admin
 * API — server-side only, the service key never leaves the process.
 *
 * Without it: 503 with honest instructions. There is deliberately NO
 * anon-key fallback — reading OTHER users' roles is exactly what the
 * admin_roles RLS ("self read") policy forbids.
 */

interface AdminRoleRow {
  user_id: string
  role: string
  granted_at: string
  granted_by: string | null
}

export async function GET(req: NextRequest) {
  const gate = await requireSuperAdmin(req)
  if (!gate.ok) return gate.response

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!serviceKey || !url) {
    return NextResponse.json(
      {
        available: false,
        reason:
          "Listing the admin roster requires SUPABASE_SERVICE_ROLE_KEY (RLS only lets each user read their own role). Set it in Vercel to enable this page.",
      },
      { status: 503 }
    )
  }

  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` }

  let roles: AdminRoleRow[]
  try {
    const res = await fetch(
      `${url}/rest/v1/admin_roles?select=user_id,role,granted_at,granted_by&order=granted_at.asc`,
      { headers, cache: "no-store" }
    )
    if (!res.ok) throw new Error(`admin_roles HTTP ${res.status}`)
    roles = (await res.json()) as AdminRoleRow[]
  } catch (e) {
    return NextResponse.json(
      { available: false, reason: e instanceof Error ? e.message : "admin_roles read failed" },
      { status: 503 }
    )
  }

  // map user ids → emails via the Auth admin API (service-key only)
  const emails = new Map<string, string | null>()
  try {
    const res = await fetch(`${url}/auth/v1/admin/users?per_page=200`, {
      headers,
      cache: "no-store",
    })
    if (res.ok) {
      const data = (await res.json()) as { users?: Array<{ id: string; email?: string | null }> }
      for (const u of data.users ?? []) emails.set(u.id, u.email ?? null)
    }
    // non-fatal: roster still renders with "email not resolvable"
  } catch {
    /* emails stay unresolved */
  }

  return NextResponse.json(
    {
      available: true,
      admins: roles.map((r) => ({
        userId: r.user_id,
        email: emails.get(r.user_id) ?? null,
        role: r.role === "super_admin" || r.role === "admin" ? r.role : "unknown",
        grantedAt: r.granted_at,
        grantedBy: r.granted_by,
      })),
    },
    { headers: { "cache-control": "no-store" } }
  )
}
