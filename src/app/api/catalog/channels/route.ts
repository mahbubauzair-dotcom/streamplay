import { NextRequest, NextResponse } from "next/server"
import { getChannelsByIds, queryChannels } from "@/lib/catalog"
import type { SortKey } from "@/lib/types"

export const dynamic = "force-dynamic"

const SORTS: SortKey[] = ["relevance", "name", "shuffle"]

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
    return NextResponse.json({ items: getChannelsByIds(list) })
  }

  const sortParam = sp.get("sort") as SortKey | null
  const result = queryChannels({
    q: sp.get("q") ?? undefined,
    country: sp.get("country") ?? undefined,
    category: sp.get("category") ?? undefined,
    sort: sortParam && SORTS.includes(sortParam) ? sortParam : "relevance",
    page: Number(sp.get("page")) || 1,
    limit: Number(sp.get("limit")) || 60,
    verified: sp.get("verified") === "1",
  })
  return NextResponse.json(result)
}
