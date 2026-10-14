import "server-only"
import { getProviderConfig, type LineId, type ProviderLine } from "./config"

/**
 * StreamPlay Connection Pool Manager — server-side, in-process.
 *
 * Tracks the health of the seven authorized provider lines, hands out lines
 * to playback requests, enforces per-line connection caps (leases), applies
 * cooldowns after transient failures, permanently retires lines that fail
 * authorization, and records a sanitized failover history.
 *
 * CLASSIFICATION POLICY (matches the operator contract):
 * - auth_invalid / account_banned / account_expired → LINE failure: the line
 *   is marked dead and playback fails over to the next eligible line.
 * - connections_full (provider max-connections hit) → line busy: short
 *   cooldown, failover to the next eligible line.
 * - timeout / unreachable / upstream_error → transient: escalating cooldown,
 *   failover.
 * - region_locked (genuine 403/451 geo/forbidden) or content_gone (404) →
 *   CONTENT-level: reported to the player immediately. The pool NEVER cycles
 *   through other lines to circumvent geo-blocks or licensing restrictions.
 *
 * State lives on globalThis (survives HMR; per serverless instance). Every
 * exported snapshot is credential-free.
 */

export type FailureCategory =
  | "auth_invalid"
  | "account_banned"
  | "account_expired"
  | "region_locked"
  | "content_gone"
  | "connections_full"
  | "upstream_error"
  | "timeout"
  | "unreachable"
  | "unknown"

export type LineStatus = "unknown" | "ok" | "cooldown" | "dead" | "unconfigured"

export interface LineState {
  status: LineStatus
  lastCheckAt: string | null
  lastOkAt: string | null
  lastErrorCategory: FailureCategory | null
  cooldownUntil: number
  consecutiveFailures: number
  lastServedAt: number
  failoverCount: number
}

/** Categories that are genuine line failures (worth failing over from). */
const LINE_FAILURES: ReadonlySet<FailureCategory> = new Set([
  "auth_invalid",
  "account_banned",
  "account_expired",
  "connections_full",
  "upstream_error",
  "timeout",
  "unreachable",
])

/** Categories that must be reported, never cycled around. */
const CONTENT_FAILURES: ReadonlySet<FailureCategory> = new Set([
  "region_locked",
  "content_gone",
])

/** Categories that mean the credentials themselves are unusable. */
const DEAD_CATEGORIES: ReadonlySet<FailureCategory> = new Set([
  "auth_invalid",
  "account_banned",
  "account_expired",
])

export function isLineFailure(c: FailureCategory): boolean {
  return LINE_FAILURES.has(c)
}
export function isContentFailure(c: FailureCategory): boolean {
  return CONTENT_FAILURES.has(c)
}

// ---------------------------------------------------------------------------
// Events (sanitized failover history)
// ---------------------------------------------------------------------------

export type PoolEventAction =
  | "failover"
  | "cooldown"
  | "marked-dead"
  | "reported"
  | "health"
  | "released"

export interface PoolEvent {
  at: string
  channelId: string
  line: number | null
  action: PoolEventAction
  category: FailureCategory | null
  detail?: string
}

const EVENTS_MAX = 60

// ---------------------------------------------------------------------------
// Leases — track provider connection slots per line (never exceed maxConn)
// ---------------------------------------------------------------------------

interface Lease {
  streamId: string
  renewedAt: number
}

const LEASE_TTL_MS = 5 * 60 * 1000

// ---------------------------------------------------------------------------
// Pool singleton
// ---------------------------------------------------------------------------

interface PoolGlobal {
  lines: Map<LineId, LineState>
  /** line -> streamId -> lease */
  leases: Map<LineId, Map<string, Lease>>
  events: PoolEvent[]
  healthInFlight: Promise<unknown> | null
  lastServedCounter: number
}

const g = globalThis as unknown as { __spPool?: PoolGlobal }

function pool(): PoolGlobal {
  if (!g.__spPool) {
    g.__spPool = {
      lines: new Map(),
      leases: new Map(),
      events: [],
      healthInFlight: null,
      lastServedCounter: 0,
    }
  }
  return g.__spPool
}

/** Accessor for a line's mutable state (shared with health.ts). */
export function lineState(id: LineId): LineState {
  const p = pool()
  let st = p.lines.get(id)
  if (!st) {
    st = {
      status: "unknown",
      lastCheckAt: null,
      lastOkAt: null,
      lastErrorCategory: null,
      cooldownUntil: 0,
      consecutiveFailures: 0,
      lastServedAt: 0,
      failoverCount: 0,
    }
    p.lines.set(id, st)
  }
  return st
}

export function pushEvent(e: PoolEvent): void {
  const p = pool()
  p.events.push(e)
  if (p.events.length > EVENTS_MAX) p.events.splice(0, p.events.length - EVENTS_MAX)
}

// ---------------------------------------------------------------------------
// Leases
// ---------------------------------------------------------------------------

function leaseMap(id: LineId): Map<string, Lease> {
  const p = pool()
  let m = p.leases.get(id)
  if (!m) {
    m = new Map()
    p.leases.set(id, m)
  }
  return m
}

function purgeExpiredLeases(id: LineId): void {
  const m = leaseMap(id)
  const now = Date.now()
  for (const [sid, lease] of m) {
    if (now - lease.renewedAt > LEASE_TTL_MS) m.delete(sid)
  }
}

export function activeLeaseCount(id: LineId): number {
  purgeExpiredLeases(id)
  return leaseMap(id).size
}

/** Find the line currently holding a live lease for this stream (affinity). */
export function lineForStream(streamId: string): LineId | null {
  const p = pool()
  const now = Date.now()
  for (const [id, m] of p.leases) {
    for (const [sid, lease] of m) {
      if (sid === streamId) {
        if (now - lease.renewedAt > LEASE_TTL_MS) {
          m.delete(sid)
        } else {
          return id
        }
      }
    }
  }
  return null
}

export function acquireLease(id: LineId, streamId: string): boolean {
  const cfg = getProviderConfig()
  const line = cfg.lines.find((l) => l.id === id)
  if (!line) return false
  const m = leaseMap(id)
  purgeExpiredLeases(id)
  const existing = m.get(streamId)
  if (existing) {
    existing.renewedAt = Date.now()
    return true
  }
  if (m.size >= line.maxConn) return false
  m.set(streamId, { streamId, renewedAt: Date.now() })
  return true
}

export function renewLease(id: LineId, streamId: string): boolean {
  return acquireLease(id, streamId)
}

/**
 * Renew every lease currently held for this stream (used by /via/ child
 * requests, which are bound to a node session rather than a specific line).
 * Returns true when at least one live lease was renewed.
 */
export function renewLeasesForStream(streamId: string): boolean {
  const p = pool()
  let any = false
  for (const id of p.leases.keys()) {
    if (leaseMap(id).has(streamId)) {
      const lease = leaseMap(id).get(streamId)
      if (lease) {
        lease.renewedAt = Date.now()
        any = true
      }
    }
  }
  return any
}

export function releaseLease(id: LineId, streamId: string): void {
  leaseMap(id).delete(streamId)
  pushEvent({
    at: new Date().toISOString(),
    channelId: streamId,
    line: id,
    action: "released",
    category: null,
  })
}

// ---------------------------------------------------------------------------
// Selection
// ---------------------------------------------------------------------------

export type SelectionResult =
  | { ok: true; line: ProviderLine }
  | { ok: false; error: "provider_not_configured" | "all_busy" | "none_eligible" }

/**
 * Pick the best eligible line for a new playback:
 * 1. stream affinity — the line already serving this stream keeps serving it
 * 2. lines with a free connection slot, round-robin
 * 3. never exceed maxConn per line; never hand out dead/cooldown lines
 */
export function selectLine(channelId: string): SelectionResult {
  const cfg = getProviderConfig()
  if (!cfg.configured || cfg.lines.length === 0) return { ok: false, error: "provider_not_configured" }

  // affinity: same stream stays on its line (manifest reloads, retries)
  const held = lineForStream(channelId)
  if (held !== null) {
    const st = lineState(held)
    const alive = st.status !== "dead" && Date.now() >= st.cooldownUntil
    const hasLease = leaseMap(held).has(channelId)
    const line = cfg.lines.find((l) => l.id === held)
    if (alive && hasLease && line) {
      st.lastServedAt = ++pool().lastServedCounter
      return { ok: true, line }
    }
    // stale/dead affinity → drop it and reselect below
    releaseLease(held, channelId)
  }

  const now = Date.now()
  const eligible = cfg.lines.filter((l) => {
    const st = lineState(l.id)
    return st.status !== "dead" && now >= st.cooldownUntil
  })
  if (eligible.length === 0) {
    return { ok: false, error: "none_eligible" }
  }

  const free = eligible.filter((l) => activeLeaseCount(l.id) < l.maxConn)
  const candidates = free.length > 0 ? free : []
  if (candidates.length === 0) return { ok: false, error: "all_busy" }

  candidates.sort((a, b) => lineState(a.id).lastServedAt - lineState(b.id).lastServedAt)
  const chosen = candidates[0]
  // provisionally hold the slot now (closes the select→fetch race); the
  // caller renews on success and releases on failure
  if (!acquireLease(chosen.id, channelId)) {
    return { ok: false, error: "all_busy" }
  }
  lineState(chosen.id).lastServedAt = ++pool().lastServedCounter
  return { ok: true, line: chosen }
}

// ---------------------------------------------------------------------------
// Success / failure recording
// ---------------------------------------------------------------------------

const BASE_COOLDOWN_MS = 30_000
const MAX_COOLDOWN_MS = 10 * 60_000
const DEAD_RECHECK_MS = 30 * 60_000

export function recordSuccess(id: LineId): void {
  const st = lineState(id)
  st.status = "ok"
  st.consecutiveFailures = 0
  st.lastOkAt = new Date().toISOString()
  st.lastErrorCategory = null
  st.cooldownUntil = 0
}

export function recordFailure(
  id: LineId,
  category: FailureCategory,
  opts: { channelId?: string; detail?: string } = {}
): void {
  const st = lineState(id)
  st.lastErrorCategory = category
  st.lastCheckAt = new Date().toISOString()
  st.consecutiveFailures += 1

  if (DEAD_CATEGORIES.has(category)) {
    st.status = "dead"
    // dead lines may be re-probed by an explicit admin health check; add a
    // safety cooldown so automatic traffic never hammers a banned account
    st.cooldownUntil = Date.now() + DEAD_RECHECK_MS
    pushEvent({
      at: st.lastCheckAt,
      channelId: opts.channelId ?? "",
      line: id,
      action: "marked-dead",
      category,
      detail: opts.detail,
    })
    return
  }

  const escalate = Math.min(BASE_COOLDOWN_MS * 2 ** (st.consecutiveFailures - 1), MAX_COOLDOWN_MS)
  st.cooldownUntil = Date.now() + escalate
  st.status = "cooldown"
  pushEvent({
    at: st.lastCheckAt,
    channelId: opts.channelId ?? "",
    line: id,
    action: "cooldown",
    category,
    detail: opts.detail ?? `cooldown ${Math.round(escalate / 1000)}s`,
  })
}

/**
 * Record a content-level failure (geo/forbidden/404). This is NOT a line
 * fault: the line stays healthy, the pool just logs that the content was
 * reported instead of cycled.
 */
export function recordReported(
  id: LineId,
  category: FailureCategory,
  opts: { channelId?: string; detail?: string } = {}
): void {
  const st = lineState(id)
  st.lastCheckAt = new Date().toISOString()
  pushEvent({
    at: st.lastCheckAt,
    channelId: opts.channelId ?? "",
    line: id,
    action: "reported",
    category,
    detail: opts.detail,
  })
}

/** Called when playback moves from line A to line B. */
export function recordFailover(from: LineId, to: LineId, category: FailureCategory, channelId: string): void {
  lineState(from).failoverCount += 1
  pushEvent({
    at: new Date().toISOString(),
    channelId,
    line: from,
    action: "failover",
    category,
    detail: `moved to Line ${to}`,
  })
}

// ---------------------------------------------------------------------------
// Health-check single-flight
// ---------------------------------------------------------------------------

/** Prevents overlapping health checks (both per-line and global). */
export function beginHealthCheck(run: () => Promise<unknown>): { started: boolean; promise: Promise<unknown> } {
  const p = pool()
  if (p.healthInFlight) return { started: false, promise: p.healthInFlight }
  const promise = run().finally(() => {
    p.healthInFlight = null
  })
  p.healthInFlight = promise
  return { started: true, promise }
}

export function healthCheckInFlight(): boolean {
  return pool().healthInFlight !== null
}

// ---------------------------------------------------------------------------
// Snapshots (credential-free)
// ---------------------------------------------------------------------------

export interface LineSnapshot {
  id: number
  status: LineStatus
  lastCheckAt: string | null
  lastOkAt: string | null
  lastErrorCategory: FailureCategory | null
  cooldownRemainingSec: number
  consecutiveFailures: number
  activeLeases: number
  maxConn: number | null
  failoverCount: number
}

export function snapshotLine(id: LineId, configured: boolean, maxConn: number | null): LineSnapshot {
  const st = lineState(id)
  const now = Date.now()
  return {
    id,
    status: !configured ? "unconfigured" : st.status,
    lastCheckAt: st.lastCheckAt,
    lastOkAt: st.lastOkAt,
    lastErrorCategory: st.lastErrorCategory,
    cooldownRemainingSec: configured ? Math.max(0, Math.ceil((st.cooldownUntil - now) / 1000)) : 0,
    consecutiveFailures: st.consecutiveFailures,
    activeLeases: configured ? activeLeaseCount(id) : 0,
    maxConn,
    failoverCount: st.failoverCount,
  }
}

export function snapshotEvents(): PoolEvent[] {
  return [...pool().events].reverse().slice(0, 40)
}

/** Test hook. */
export function resetPool(): void {
  const p = pool()
  p.lines.clear()
  p.leases.clear()
  p.events.length = 0
  p.healthInFlight = null
  p.lastServedCounter = 0
}
