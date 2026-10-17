import { NextRequest, NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"
import { queryMovies, querySeries } from "@/lib/zeo"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 30

/**
 * GET /api/admin/catalog?kind=movie|series&q=&sort=&page=&limit=
 *
 * Real, read-only view of the on-device catalog registry (data/zeo/zeo.db) —
 * the exact dataset the public /movies and /webseries pages render, via the
 * same queryMovies/querySeries accessors (dedupe + year sanitation included).
 *
 * Admin gate re-verified on every call. Read-only by design: the registry is
 * owned by the catalog pipeline, the admin UI only browses it. If the
 * dataset is missing in an environment the route answers
 * `{ available: false }` with 200 — the UI shows an honest unavailable state,
 * never sample rows.
 */
export async function GET(req: NextRequest) {
  const gate = await requireAdmin(req)
  if (!gate.ok) return gate.response

  const sp = req.nextUrl.searchParams
  const kind = sp.get("kind") === "series" ? "series" : "movie"
  const q = (sp.get("q") ?? "").trim().slice(0, 120) || undefined
  const sortRaw = sp.get("sort") ?? undefined
  const page = Math.max(1, Number(sp.get("page")) || 1)
  const limit = Math.min(120, Math.max(12, Number(sp.get("limit")) || 48))

  try {
    if (kind === "movie") {
      const sort = ["az", "za", "oldest"].includes(sortRaw ?? "") ? sortRaw : undefined // default: newest
      const r = queryMovies({ q, sort, page, limit })
      return NextResponse.json({ available: true, kind, ...r }, { headers: { "cache-control": "no-store" } })
    }
    const sort = sortRaw === "largest" || sortRaw === "newest" ? sortRaw : undefined // default: A–Z
    const r = querySeries({ q, sort, page, limit })
    return NextResponse.json({ available: true, kind, ...r }, { headers: { "cache-control": "no-store" } })
  } catch {
    return NextResponse.json(
      {
        available: false,
        kind,
        items: [],
        total: 0,
        page: 1,
        limit,
        error: "catalog dataset unavailable in this environment",
      },
      { headers: { "cache-control": "no-store" } }
    )
  }
}
