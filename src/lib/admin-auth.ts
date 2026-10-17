import { NextRequest, NextResponse } from "next/server"

/**
 * StreamPlay admin authorization — Supabase Auth + server-side role lookup.
 *
 * The retired custom bearer-token system (shared secret in an env var) is
 * fully removed. Every admin API call must now carry the caller's Supabase
 * access token (Authorization: Bearer <access_token>). Verification happens
 * HERE, on the server, in three steps that cannot be satisfied by
 * client-side state:
 *
 *   1. IDENTITY — the JWT is validated by Supabase Auth itself
 *      (GET {SUPABASE_URL}/auth/v1/user). An invalid/expired token fails.
 *   2. ROLE — the caller's role is read from the `admin_roles` table. When
 *      SUPABASE_SERVICE_ROLE_KEY is configured it is used (server-only);
 *      otherwise the lookup runs with the caller's own JWT against the
 *      "read your own row" RLS policy (supabase/schema-admin-roles.sql).
 *      No row => not an administrator, even though authentication succeeded.
 *   3. TIER — routes declare the minimum role ("admin" or "super_admin");
 *      super_admin satisfies both. A successful login NEVER grants admin
 *      access by itself.
 *
 * Clients can neither read other users' roles nor write any row of
 * admin_roles (no write policies exist); role management happens exclusively
 * in the Supabase Dashboard.
 *
 * `selfOrigin` below is unchanged: it is the same-origin guard for admin
 * self-scans (SSRF protection), independent of how admins authenticate.
 */

const AUTH_ANON_KEY = () => process.env.AUTH_ANON_KEY ?? process.env.SUPABASE_ANON_KEY

export type AdminRole = "admin" | "super_admin"

const ROLE_RANK: Record<AdminRole, number> = { admin: 1, super_admin: 2 }

export interface AdminIdentity {
  userId: string
  email: string | null
  role: AdminRole
}

export type AdminAuthz =
  | { ok: true; identity: AdminIdentity }
  | { ok: false; status: 401 | 403 | 503; error: string; configured: boolean }

function configured(): boolean {
  return Boolean(process.env.SUPABASE_URL && AUTH_ANON_KEY())
}

/** Error response for a failed authorization result (401 / 403 / 503). */
export function adminAuthzError(result: Extract<AdminAuthz, { ok: false }>): NextResponse {
  return NextResponse.json(
    { error: result.error, configured: result.configured },
    { status: result.status }
  )
}

/** Convenience gate: `const authz = await verifyAdmin(req, "admin")`. */
export async function verifyAdmin(
  req: NextRequest,
  minimum: AdminRole = "admin"
): Promise<AdminAuthz> {
  if (!configured()) {
    return {
      ok: false,
      status: 503,
      error: "admin auth not configured (SUPABASE_URL / SUPABASE_ANON_KEY missing)",
      configured: false,
    }
  }

  const header = req.headers.get("authorization") ?? ""
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : ""
  if (!token) return { ok: false, status: 401, error: "unauthenticated", configured: true }

  // --- 1. identity: Supabase Auth validates the access token ---
  let userId: string
  let email: string | null
  try {
    const res = await fetch(`${process.env.SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: AUTH_ANON_KEY() as string, Authorization: `Bearer ${token}` },
    })
    // Supabase Auth rejects bad tokens with 401 (expired/revoked) or 400/403
    // (malformed / non-JWT strings) — all of these mean "caller not
    // authenticated", never "service down". Anything else non-OK is a real
    // outage and reported honestly as 503.
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      return { ok: false, status: 401, error: "invalid or expired session", configured: true }
    }
    if (!res.ok) {
      return { ok: false, status: 503, error: "auth service unavailable", configured: true }
    }
    const user = (await res.json()) as { id?: string; email?: string | null }
    if (!user?.id) {
      return { ok: false, status: 401, error: "invalid session", configured: true }
    }
    userId = user.id
    email = user.email ?? null
  } catch {
    return { ok: false, status: 503, error: "auth service unreachable", configured: true }
  }

  // --- 2. role: server-side lookup in admin_roles (RLS-gated / service key) ---
  const role = await lookupRole(userId, token)
  if (!role) {
    // Authenticated, but never granted an admin role — no dashboard access.
    return { ok: false, status: 403, error: "not an administrator", configured: true }
  }

  // --- 3. tier ---
  if (ROLE_RANK[role] < ROLE_RANK[minimum]) {
    return { ok: false, status: 403, error: "insufficient role", configured: true }
  }
  return { ok: true, identity: { userId, email, role } }
}

async function lookupRole(userId: string, userJwt: string): Promise<AdminRole | null> {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const key = (serviceKey || AUTH_ANON_KEY()) as string
  const authHeader = serviceKey ? `Bearer ${serviceKey}` : `Bearer ${userJwt}` // RLS "read your own row" — cannot return another user's row
  try {
    const res = await fetch(
      `${process.env.SUPABASE_URL}/rest/v1/admin_roles?select=role&user_id=eq.${encodeURIComponent(userId)}`,
      { headers: { apikey: key, Authorization: authHeader } }
    )
    if (!res.ok) return null
    const rows = (await res.json()) as { role: AdminRole }[]
    const role = rows?.[0]?.role
    return role === "super_admin" || role === "admin" ? role : null
  } catch {
    return null
  }
}

/** True when the deployment has the minimum configuration for admin auth. */
export function adminAuthConfigured(): boolean {
  return configured()
}

/**
 * Resolve the ONLY origin this deployment may scan: its own public origin.
 * NEXT_PUBLIC_SITE_URL wins when set (stable across custom domains);
 * otherwise the origin the admin request itself came from. Localhost origins
 * are allowed for local development self-scans but are rejected for scans
 * resolved from a public HTTPS origin (see checkSameOriginUrl).
 */
export function selfOrigin(req: NextRequest): string | null {
  const configured = process.env.NEXT_PUBLIC_SITE_URL
  let origin: string | null = null
  if (configured) {
    try {
      origin = new URL(configured).origin
    } catch {
      origin = null
    }
  }
  if (!origin) {
    try {
      origin = new URL(req.url).origin
    } catch {
      return null
    }
  }
  // normalize a bind-address host (0.0.0.0 / [::]) to localhost so local
  // self-scans work; production never resolves this way (custom domain host)
  try {
    const u = new URL(origin)
    if (u.hostname === "0.0.0.0" || u.hostname === "[::]" || u.hostname === "::") {
      origin = `${u.protocol}//localhost${u.port ? `:${u.port}` : ""}`
    }
  } catch {
    return null
  }
  if (origin.includes("localhost") || origin.includes("127.0.0.1")) {
    // dev self-scan: only acceptable when the request itself is local
    let reqOrigin = new URL(req.url).origin
    try {
      const ru = new URL(reqOrigin)
      if (ru.hostname === "0.0.0.0" || ru.hostname === "[::]" || ru.hostname === "::") {
        reqOrigin = `${ru.protocol}//localhost${ru.port ? `:${ru.port}` : ""}`
      }
    } catch {
      /* keep raw */
    }
    if (reqOrigin !== origin) return null
  }
  return origin
}
