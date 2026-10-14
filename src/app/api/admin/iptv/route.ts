import { NextRequest, NextResponse } from "next/server"
import { adminTokenOk, adminUnauthorized } from "@/lib/admin-auth"
import { countChannelsByIdPrefix } from "@/lib/catalog"
import { fetchAllXtreamAccounts, xtreamEnv } from "@/lib/xtream"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"
export const maxDuration = 60

/**
 * Operator endpoint behind /admin/iptv — live status of every PlayBeat IPTV
 * (Xtream) line in the pool plus how many line channels are in the catalog.
 *
 * Line credentials live ONLY in server env (XTREAM_HOST / XTREAM_LINES);
 * this endpoint reports status, never exposes them.
 */
export async function GET(req: NextRequest) {
  if (!adminTokenOk(req)) return adminUnauthorized()

  const { configured, lines } = xtreamEnv()
  const ingested = countChannelsByIdPrefix("pb-")

  if (!configured) {
    return NextResponse.json({
      configured: false,
      lines: 0,
      ingested,
      note: "XTREAM_HOST / XTREAM_LINES are not set in this environment",
    })
  }

  const accounts = await fetchAllXtreamAccounts()
  return NextResponse.json({
    configured: true,
    lines: lines.length,
    ingested,
    accounts,
    checkedAt: new Date().toISOString(),
  })
}

