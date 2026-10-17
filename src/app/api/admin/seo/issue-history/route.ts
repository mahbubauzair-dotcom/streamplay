import { NextRequest, NextResponse } from "next/server"
import { verifyAdmin, adminAuthzError } from "@/lib/admin-auth"
import { rest } from "@/lib/seo/store"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/admin/seo/issue-history?check=<check name>&url=<page url>
 *
 * Real first-seen / last-seen for one (check, url) pair across ALL stored
 * scans — derived from the seo_issues + seo_scans rows, never guessed.
 * `detailChanged` is true when the evidence text differs between occurrences
 * (i.e. the issue's observed value changed since it first appeared).
 *
 * Returns { available:false } when the audit store is not configured so the
 * UI can show an honest empty state instead of fabricated history.
 */

interface IssueMini {
  scan_id: string
  detail: string
}
interface ScanMini {
  id: string
  started_at: string
}

export async function GET(req: NextRequest) {
  const authz = await verifyAdmin(req)
  if (!authz.ok) return adminAuthzError(authz)

  const check = req.nextUrl.searchParams.get("check")?.trim() ?? ""
  const url = req.nextUrl.searchParams.get("url")?.trim() ?? ""
  if (!check || !url) {
    return NextResponse.json({ error: "check and url query parameters are required" }, { status: 400 })
  }

  const rows = await rest<IssueMini>(
    `seo_issues?select=scan_id,detail&check=eq.${encodeURIComponent(check)}&url=eq.${encodeURIComponent(url)}`
  )
  if (rows === null) {
    return NextResponse.json({ available: false, reason: "audit storage unavailable (Supabase env or schema-seo.sql)" })
  }
  if (rows.length === 0) {
    return NextResponse.json({ available: true, firstSeen: null, lastSeen: null, timesSeen: 0, detailChanged: false })
  }

  const scanIds = [...new Set(rows.map((r) => r.scan_id))]
  const scans = await rest<ScanMini>(
    `seo_scans?select=id,started_at&id=in.(${scanIds.map((id) => `"${id}"`).join(",")})&order=started_at.asc`
  )
  const startedById = new Map((scans ?? []).map((s) => [s.id, s.started_at]))
  const times = rows
    .map((r) => startedById.get(r.scan_id))
    .filter((t): t is string => Boolean(t))
    .sort()

  const details = [...new Set(rows.map((r) => r.detail))]

  return NextResponse.json({
    available: true,
    firstSeen: times[0] ?? null,
    lastSeen: times[times.length - 1] ?? null,
    timesSeen: times.length,
    detailChanged: details.length > 1,
  })
}
