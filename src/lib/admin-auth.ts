import { NextRequest, NextResponse } from "next/server"

/**
 * Shared admin gate for the SEO module API — identical semantics to the
 * existing /api/admin/streams route: Bearer ADMIN_TOKEN, and when the token
 * is not configured the API reports { error, configured:false } so the panel
 * can honestly say "not configured" instead of pretending.
 */

export function adminTokenOk(req: NextRequest): boolean {
  const token = process.env.ADMIN_TOKEN
  if (!token) return false
  const header = req.headers.get("authorization") ?? ""
  return header === `Bearer ${token}`
}

export function adminUnauthorized(): NextResponse {
  return NextResponse.json(
    { error: "unauthorized", configured: Boolean(process.env.ADMIN_TOKEN) },
    { status: 401 }
  )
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
