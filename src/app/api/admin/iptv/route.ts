import { NextRequest, NextResponse } from "next/server"
import { adminTokenOk, adminUnauthorized } from "@/lib/admin-auth"
import { countChannelsByIdPrefix } from "@/lib/catalog"
import { fetchXtreamAccount, xtreamEnv } from "@/lib/xtream"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"
export const maxDuration = 30

/**
 * Operator endpoint behind /admin/iptv — live status of the PlayBeat IPTV
 * (Xtream) line plus how many of its channels are present in the catalog.
 *
 * Line credentials live ONLY in server env (XTREAM_HOST / XTREAM_USER /
 * XTREAM_PASS); this endpoint reports status, never exposes them.
 */
export async function GET(req: NextRequest) {
  if (!adminTokenOk(req)) return adminUnauthorized()

  const { configured } = xtreamEnv()
  const ingested = countChannelsByIdPrefix("pb-")

  if (!configured) {
    return NextResponse.json({
      configured: false,
      ingested,
      note: "XTREAM_HOST / XTREAM_USER / XTREAM_PASS are not set in this environment",
    })
  }

  const account = await fetchXtreamAccount()
  return NextResponse.json({
    configured: true,
    ingested,
    account,
    checkedAt: new Date().toISOString(),
  })
}
