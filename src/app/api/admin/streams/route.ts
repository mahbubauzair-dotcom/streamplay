import { NextRequest, NextResponse } from "next/server"
import { getFlagsFor, queryChannels, type QueryResult } from "@/lib/catalog"
import { insertStreamChecks, refreshStreamFlags } from "@/lib/stream-flags"
import { requireAdmin } from "@/lib/admin-auth"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * Admin stream panel API — gated by Supabase admin_roles (see
 * src/lib/admin-auth.ts): every call must carry a valid admin session's
 * access token; enforcement is entirely server-side.
 *
 *   GET  /api/admin/streams?q=...&page=1     search the directory (incl. hidden)
 *   POST /api/admin/streams                  { channelId, action } where action is
 *                                            "unlist" | "restore" | "probe"
 *
 * When Supabase auth is not configured the API reports itself as not
 * configured instead of pretending to work — the panel then shows setup
 * instructions.
 */

export async function GET(req: NextRequest) {
  const gate = await requireAdmin(req)
  if (!gate.ok) return gate.response
  const sp = req.nextUrl.searchParams
  const result: QueryResult = queryChannels({
    q: sp.get("q") ?? undefined,
    country: sp.get("country") ?? undefined,
    category: sp.get("category") ?? undefined,
    sort: "relevance",
    page: Number(sp.get("page")) || 1,
    limit: Math.min(120, Number(sp.get("limit")) || 40),
    includeHidden: true, // admin sees unlisted channels too
  })
  const flags = getFlagsFor(result.items.map((c) => c.id))
  await refreshStreamFlags()
  return NextResponse.json({ ...result, flags })
}

export async function POST(req: NextRequest) {
  const gate = await requireAdmin(req)
  if (!gate.ok) return gate.response
  let body: { channelId?: string; action?: string }
  try {
    body = (await req.json()) as typeof body
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 })
  }
  const { channelId, action } = body
  if (!channelId || !action) {
    return NextResponse.json({ error: "channelId and action required" }, { status: 400 })
  }
  if (!["unlist", "restore"].includes(action)) {
    return NextResponse.json({ error: "unknown action" }, { status: 400 })
  }

  const unlist = action === "unlist"
  const ok = await insertStreamChecks([
    {
      channel_id: channelId,
      // unlist rows record the channel as not-ok; restore rows as ok
      ok: !unlist,
      active: !unlist,
      reason: unlist ? "admin-unlist" : "admin-restore",
      source: "admin",
    },
  ])
  if (!ok) {
    return NextResponse.json(
      { error: "could not persist (is Supabase configured and schema-phase2.sql applied?)" },
      { status: 503 }
    )
  }
  await refreshStreamFlags()
  return NextResponse.json({ ok: true, channelId, action })
}
