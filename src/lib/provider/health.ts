import "server-only"
import { getProviderConfig, type LineId, type ProviderLine } from "./config"
import {
  beginHealthCheck,
  healthCheckInFlight,
  lineState,
  pushEvent,
  recordFailure,
  recordSuccess,
  type FailureCategory,
} from "./pool"
import { normalizeBaseUrl } from "./config"

/**
 * Line health checks via the provider's player_api account endpoint.
 *
 * NEVER opens a video stream — account info costs no connection slots, so
 * the pool can verify all seven lines without disturbing live viewers.
 * Checks are single-flight (global) so overlapping admin/cron triggers
 * collapse into one run.
 */

export interface LineAccountInfo {
  ok: boolean
  /** sanitized panel status, e.g. "Active" / "Banned" / "Expired" */
  status?: string
  error?: FailureCategory | "not_configured" | "timeout" | "unreachable" | "bad_response"
  expiry?: string | null
  isTrial?: boolean
  maxConnections?: number | null
  activeConnections?: number | null
  checkedAt: string
}

interface PlayerApiUserInfo {
  auth?: unknown
  status?: unknown
  exp_date?: unknown
  is_trial?: unknown
  max_connections?: unknown
  active_cons?: unknown
}

function panelStatusFor(err: string): string | undefined {
  if (err === "USER_BAN") return "Banned"
  if (err === "INVALID_AUTH") return "Invalid credentials"
  if (err === "AUTH_EXPIRED") return "Expired"
  return undefined
}

export function panelErrorToCategory(err: string): FailureCategory | "bad_response" {
  if (err === "USER_BAN") return "account_banned"
  if (err === "INVALID_AUTH") return "auth_invalid"
  if (err === "AUTH_EXPIRED") return "account_expired"
  if (err === "PASSWORD_DEFAULT") return "auth_invalid"
  return "bad_response"
}

/** Check one line with the lightweight account endpoint and update pool state. */
export async function checkLine(line: ProviderLine, baseUrl: string, timeoutMs = 8_000): Promise<LineAccountInfo> {
  const checkedAt = new Date().toISOString()
  const auth = `username=${encodeURIComponent(line.user)}&password=${encodeURIComponent(line.pass)}`
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(`${baseUrl}/player_api.php?${auth}`, {
      signal: ctrl.signal,
      cache: "no-store",
      headers: { Accept: "application/json" },
    })
    const body = (await res.json().catch(() => null)) as
      | { user_info?: PlayerApiUserInfo; error?: unknown }
      | null

    const rawErr = body?.error ? String(body.error) : null
    const authOk = body?.user_info?.auth === 1

    if (!authOk) {
      const category = rawErr ? panelErrorToCategory(rawErr) : res.ok ? "bad_response" : "upstream_error"
      recordFailure(line.id, category === "bad_response" ? "unknown" : (category as FailureCategory), {
        detail: "account check",
      })
      const info: LineAccountInfo = {
        ok: false,
        ...(rawErr ? { status: panelStatusFor(rawErr) } : {}),
        error: category === "bad_response" ? "bad_response" : (category as LineAccountInfo["error"]),
        checkedAt,
      }
      cacheLineHealth(line.id, info)
      return info
    }

    const ui = body!.user_info ?? {}
    recordSuccess(line.id)
    lineState(line.id).lastCheckAt = checkedAt
    const info: LineAccountInfo = {
      ok: true,
      status: typeof ui.status === "string" ? ui.status : "Active",
      expiry: ui.exp_date ? new Date(Number(ui.exp_date) * 1000).toISOString() : null,
      isTrial: Number(ui.is_trial) === 1,
      maxConnections: ui.max_connections != null ? Number(ui.max_connections) : null,
      activeConnections: ui.active_cons != null ? Number(ui.active_cons) : null,
      checkedAt,
    }
    cacheLineHealth(line.id, info)
    return info
  } catch (e) {
    const aborted = e instanceof Error && (e.name === "AbortError" || e.name === "TimeoutError")
    recordFailure(line.id, aborted ? "timeout" : "unreachable", { detail: "account check" })
    const info: LineAccountInfo = { ok: false, error: aborted ? "timeout" : "unreachable", checkedAt }
    cacheLineHealth(line.id, info)
    return info
  } finally {
    clearTimeout(timer)
  }
}

// ---------------------------------------------------------------------------
// Last health results cache (per server instance) — powers the admin snapshot
// without triggering a check on every GET.
// ---------------------------------------------------------------------------

const gHealth = globalThis as unknown as { __spHealth?: Map<LineId, LineAccountInfo> }

function healthCache(): Map<LineId, LineAccountInfo> {
  if (!gHealth.__spHealth) gHealth.__spHealth = new Map()
  return gHealth.__spHealth
}

function cacheLineHealth(id: LineId, info: LineAccountInfo): void {
  healthCache().set(id, info)
}

/** Last known account info for a line (null when never checked on this instance). */
export function getLastLineHealth(id: LineId): LineAccountInfo | null {
  return healthCache().get(id) ?? null
}

export interface HealthRunResult {
  started: boolean
  results: Map<LineId, LineAccountInfo>
}

/**
 * Check all configured lines. Single-flight: if a run is already in
 * progress the caller joins it instead of starting a second one.
 */
export async function checkAllLines(timeoutMs = 8_000): Promise<HealthRunResult> {
  const cfg = getProviderConfig()
  const results = new Map<LineId, LineAccountInfo>()
  const base = normalizeBaseUrl(process.env.STREAMPLAY_PROVIDER_BASE_URL ?? "") || cfg.baseUrl

  const run = async () => {
    await Promise.all(
      cfg.lines.map(async (line) => {
        const info = await checkLine(line, base, timeoutMs)
        results.set(line.id, info)
      })
    )
    pushEvent({
      at: new Date().toISOString(),
      channelId: "",
      line: null,
      action: "health",
      category: null,
      detail: `checked ${cfg.lines.length} line(s)`,
    })
  }

  const { started, promise } = beginHealthCheck(run)
  // await in both cases: when we started it (own results) and when joining an
  // in-flight run (its checkLine calls populate the shared health cache)
  await promise.catch(() => {})
  return { started, results }
}
