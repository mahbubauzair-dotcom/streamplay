import { NextRequest, NextResponse } from "next/server"
import { listScans, getScan, getIssues, getPages, seoStoreAvailable } from "@/lib/seo/store"
import { verifyAdmin, adminAuthzError } from "@/lib/admin-auth"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60 // literal required by Next segment config; Hobby cap

/**
 * GET /api/admin/seo/scans              — recent scan history (latest 20)
 * GET /api/admin/seo/scans?id=<scanId>  — full detail of one scan
 *                                        (issues + crawled pages)
 */
export async function GET(req: NextRequest) {
  const authz = await verifyAdmin(req)
  if (!authz.ok) return adminAuthzError(authz)
  if (!seoStoreAvailable()) {
    return NextResponse.json({ available: false, reason: "Supabase env not configured or schema-seo.sql not applied" })
  }

  const id = req.nextUrl.searchParams.get("id")
  if (id) {
    const scan = await getScan(id)
    if (!scan) return NextResponse.json({ error: "scan not found" }, { status: 404 })
    const [issues, pages] = await Promise.all([getIssues(id), getPages(id)])
    return NextResponse.json({ available: true, scan, issues, pages })
  }

  const scans = await listScans()
  return NextResponse.json({ available: true, scans: scans ?? [] })
}
