import { NextRequest, NextResponse } from "next/server"
import { getChannelsByIds, queryChannels } from "@/lib/catalog"
import { refreshStreamFlags } from "@/lib/stream-flags"
import type { SortKey } from "@/lib/types"

export const dynamic = "force-dynamic"

const SORTS: SortKey[] = ["relevance", "name", "shuffle", "country", "category"]

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams

  // Batch mode: fetch specific channels (favorites, recents, similar)
  const ids = sp.get("ids")
  if (ids) {
    const list = ids
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 120)
    return NextResponse.json(
      { items: getChannelsByIds(list) },
      { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=600" } }
    )
  }

  // pull fresh unlist/health flags (cached 5 min server-side; no-op when
  // Supabase isn't configured or the tables don't exist yet)
  await refreshStreamFlags()

  const sortParam = sp.get("sort") as SortKey | null
  const result = queryChannels({
    q: sp.get("q") ?? undefined,
    country: sp.get("country") ?? undefined,
    category: sp.get("category") ?? undefined,
    lang: sp.get("lang") ?? undefined,
    quality: sp.get("quality") ?? undefined,
    sort: sortParam && SORTS.includes(sortParam) ? sortParam : "relevance",
    page: Number(sp.get("page")) || 1,
    limit: Number(sp.get("limit")) || 60,
    verified: sp.get("verified") === "1",
    eligible: sp.get("eligible") === "1",
  })
  return NextResponse.json(result, {
    headers: {
      // healthy-first order changes only when probe data refreshes, so a
      // short CDN-edge TTL is safe and absorbs listing-traffic spikes
      "Cache-Control": "public, s-maxage=60, stale-while-revalidate=600",
    },
  })
}
