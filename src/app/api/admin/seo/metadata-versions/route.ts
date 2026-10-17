import { NextRequest, NextResponse } from "next/server"
import { verifyAdmin, adminAuthzError } from "@/lib/admin-auth"
import { listMetadataVersions } from "@/lib/seo/store"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/admin/seo/metadata-versions?url=<page url>
 *
 * Real save history for one page's metadata override (newest first) from the
 * seo_metadata_versions table (schema-seo-editor-extras.sql). When the
 * migration has not been applied yet the store returns null and the route
 * reports { available:false } — the UI shows an honest "history unavailable"
 * state instead of pretending.
 */

export async function GET(req: NextRequest) {
  const authz = await verifyAdmin(req)
  if (!authz.ok) return adminAuthzError(authz)

  const url = req.nextUrl.searchParams.get("url")?.trim() ?? ""
  if (!url) return NextResponse.json({ error: "url query param required" }, { status: 400 })

  const rows = await listMetadataVersions(url)
  if (rows === null) {
    return NextResponse.json({
      available: false,
      reason: "version history unavailable — run supabase/schema-seo-editor-extras.sql (additive migration)",
    })
  }
  return NextResponse.json({ available: true, versions: rows })
}
