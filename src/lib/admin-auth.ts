import { NextRequest, NextResponse } from "next/server"

/**
 * StreamPlay admin authorization — Supabase Auth + admin_roles (server-enforced).
 *
 * The legacy shared ADMIN_TOKEN system is REMOVED. There is no fallback, no
 * master token and no backdoor: every admin API call must present a valid
 * Supabase access token (signed in via /admin with email+password), and the
 * signed-in user must have a row in the `admin_roles` table with role
 * "admin" or "super_admin" (see supabase/sql/setup_admin.sql).
 *
 * Verification is always server-side, per request:
 *   1. GET {SUPABASE_URL}/auth/v1/user with the caller's access token —
 *      proves who they are (Supabase signs the token; we never parse it
 *      locally).
 *   2. Read the caller's role from `admin_roles`:
 *        - SUPABASE_SERVICE_ROLE_KEY set → service-key REST read (bypasses
 *          RLS; the lockdown-safe path, recommended in production).
 *        - otherwise → the same read with the caller's own access token;
 *          the "admin role self read" RLS policy (auth.uid() = user_id)
 *          permits exactly that one row.
 *      A user without an admin_roles row — or with any other role value —
 *      is denied. Revoking access is deleting the row: it takes effect on
 *      the very next API call (nothing is cached).
 *
 * Role management itself happens only in the Supabase Dashboard (owner),
 * which bypasses RLS by design; there is deliberately no client-facing API
 * that can read or write other users' roles.
 */

export type AdminRole = "admin" | "super_admin"

export interface AdminIdentity {
  userId: string
  email: string | null
  role: AdminRole
}

interface AuthEnv {
  url: string
  anon: string
  service: string | null
}

/**
 * Env is read lazily (per call) so deployments can configure it without a
 * module-reload deploy dance — and tests can exercise configured and
 * unconfigured paths honestly.
 */
function authEnv(): AuthEnv | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !anon) return null
  return { url, anon, service: process.env.SUPABASE_SERVICE_ROLE_KEY || null }
}

/** Admin APIs are usable only when the auth backend itself is configured. */
export function adminConfigured(): boolean {
  return authEnv() !== null
}

/** Extract the Bearer access token from the request (null when absent). */
export function bearerTokenFrom(req: NextRequest): string | null {
  const header = req.headers.get("authorization") ?? ""
  const m = header.match(/^Bearer\s+(.+)$/i)
  const token = m?.[1]?.trim()
  return token ? token : null
}

/** Minimal fetch surface the verifier needs — injectable for network-free tests. */
export interface FetchLike {
  (input: string, init?: { headers: Record<string, string> }): Promise<{
    ok: boolean
    status: number
    json: () => Promise<unknown>
  }>
}

/**
 * Core verification — network-touching logic isolated here so tests can
 * inject a fake fetch and stay network-free.
 *
 * Returns the admin identity, or null when the token is invalid OR the user
 * has no admin role (both are "unauthorized" from the route's perspective;
 * /api/admin/whoami re-runs the auth step alone to tell them apart).
 */
export async function verifyAdminAccessToken(
  accessToken: string,
  deps?: { fetch?: FetchLike }
): Promise<AdminIdentity | null> {
  const env = authEnv()
  if (!env) return null
  if (accessToken.length > 4096) return null // sanity cap
  const doFetch = (deps?.fetch ?? fetch) as FetchLike

  // 1 — identity: Supabase validates the JWT itself
  let userId: string
  let email: string | null
  try {
    const res = await doFetch(`${env.url}/auth/v1/user`, {
      headers: { apikey: env.anon, Authorization: `Bearer ${accessToken}` },
    })
    if (!res.ok) return null
    const user = (await res.json()) as { id?: unknown; email?: unknown }
    if (typeof user?.id !== "string" || user.id.length === 0) return null
    userId = user.id
    email = typeof user?.email === "string" ? user.email : null
  } catch {
    return null
  }

  // 2 — authorization: role row for exactly this user
  let role: AdminRole | null = null
  try {
    const headers = env.service
      ? { apikey: env.service, Authorization: `Bearer ${env.service}` }
      : { apikey: env.anon, Authorization: `Bearer ${accessToken}` } // RLS self read
    const res = await doFetch(
      `${env.url}/rest/v1/admin_roles?user_id=eq.${encodeURIComponent(userId)}&select=user_id,role`,
      { headers }
    )
    if (!res.ok) return null
    const rows = (await res.json()) as Array<{ role?: unknown }>
    const value = Array.isArray(rows) && rows.length === 1 ? rows[0]?.role : undefined
    role = value === "admin" || value === "super_admin" ? value : null
  } catch {
    return null
  }

  if (!role) return null
  return { userId, email, role }
}

export type AdminGate =
  | { ok: true; identity: AdminIdentity }
  | { ok: false; response: NextResponse }

/** 401 — no/invalid token, or token valid but no admin role. */
export function adminUnauthorized(): NextResponse {
  return NextResponse.json(
    { error: "unauthorized", configured: adminConfigured() },
    { status: 401 }
  )
}

/** 403 — authenticated, but the role does not meet this route's bar. */
export function adminForbidden(identity?: { email: string | null }): NextResponse {
  return NextResponse.json(
    { error: "forbidden", email: identity?.email ?? null },
    { status: 403 }
  )
}

/** 503 — deployment has not connected Supabase auth; honest, not fake. */
export function adminNotConfigured(): NextResponse {
  return NextResponse.json(
    {
      error: "auth not configured",
      configured: false,
      hint: "Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY, then create an admin via supabase/sql/setup_admin.sql.",
    },
    { status: 503 }
  )
}

/**
 * Gate for admin routes: requires any admin_roles row (admin or super_admin).
 * Usage:
 *   const gate = await requireAdmin(req)
 *   if (!gate.ok) return gate.response
 */
export async function requireAdmin(req: NextRequest): Promise<AdminGate> {
  if (!adminConfigured()) return { ok: false, response: adminNotConfigured() }
  const token = bearerTokenFrom(req)
  if (!token) return { ok: false, response: adminUnauthorized() }
  const identity = await verifyAdminAccessToken(token)
  if (!identity) return { ok: false, response: adminUnauthorized() }
  return { ok: true, identity }
}

/**
 * Gate for super-admin-only routes (Google API connection management etc.).
 * Authenticated admins with role "admin" receive 403 (not 401): they are
 * known to the system, just not allowed here.
 */
export async function requireSuperAdmin(req: NextRequest): Promise<AdminGate> {
  const gate = await requireAdmin(req)
  if (!gate.ok) return gate
  if (gate.identity.role !== "super_admin") {
    return { ok: false, response: adminForbidden(gate.identity) }
  }
  return gate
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
