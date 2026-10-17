import { NextRequest, NextResponse } from "next/server"
import { verifyAdmin, adminAuthzError } from "@/lib/admin-auth"
import { countChannelsByIdPrefix } from "@/lib/catalog"
import { describeSlots, getProviderConfig, type LineId } from "@/lib/provider/config"
import {
  snapshotEvents,
  snapshotLine,
  healthCheckInFlight,
} from "@/lib/provider/pool"
import { checkAllLines, getLastLineHealth, type LineAccountInfo } from "@/lib/provider/health"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"
export const maxDuration = 60

/**
 * Operator endpoint behind /admin/iptv — the seven-slot connection pool.
 *
 * SECURITY: line credentials live ONLY in server env
 * (STREAMPLAY_PROVIDER_BASE_URL + STREAMPLAY_LINE_<n>_USER/_PASS). Every
 * field below is safe to display: slot numbers, sanitized statuses,
 * cooldowns and sanitized failure categories. No username, password, or
 * credential-bearing URL is ever included.
 */

function buildSnapshot() {
  const cfg = getProviderConfig()
  const slots = describeSlots()
  const lines = slots.slots.map((s) => {
    const snap = snapshotLine(s.id as LineId, s.configured, s.maxConn ?? null)
    const health: LineAccountInfo | null = getLastLineHealth(s.id as LineId)
    return {
      // safe per-line metadata from config (sanitized alias + activation date)
      label: s.label ?? null,
      activeFrom: s.activeFrom ?? null,
      ...snap,
      account: health,
    }
  })
  return {
    providerConfigured: slots.providerConfigured,
    configuredCount: slots.configuredCount,
    missing: slots.missing,
    healthCheckRunning: healthCheckInFlight(),
    ingested: countChannelsByIdPrefix("pb-"),
    lines,
    events: snapshotEvents(),
    checkedAt: new Date().toISOString(),
  }
}

export async function GET(req: NextRequest) {
  const authz = await verifyAdmin(req)
  if (!authz.ok) return adminAuthzError(authz)
  const cfg = getProviderConfig()
  const snap = buildSnapshot()
  if (!cfg.configured) {
    return NextResponse.json({
      ...snap,
      note: "STREAMPLAY_PROVIDER_BASE_URL and/or STREAMPLAY_LINE_<n>_* environment variables are not set in this environment",
    })
  }
  return NextResponse.json(snap)
}

/** POST { action: "health-check" } — run a single-flight all-line health check. */
export async function POST(req: NextRequest) {
  const authz = await verifyAdmin(req)
  if (!authz.ok) return adminAuthzError(authz)

  const cfg = getProviderConfig()
  if (!cfg.configured) {
    return NextResponse.json(
      {
        ...buildSnapshot(),
        note: "Provider configuration is missing — nothing to check",
      },
      { status: 200 }
    )
  }

  let action = "health-check"
  try {
    const body = (await req.json()) as { action?: string }
    if (body?.action) action = body.action
  } catch {
    /* default action */
  }
  if (action !== "health-check") {
    return NextResponse.json({ error: "unknown_action" }, { status: 400 })
  }

  await checkAllLines()
  return NextResponse.json(buildSnapshot())
}
