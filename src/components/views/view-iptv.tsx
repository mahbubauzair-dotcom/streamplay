"use client"

/**
 * Connection Pool dashboard (/admin/iptv) — operator view over the seven
 * authorized provider lines. Same token gate as the other admin panels: the
 * ADMIN_TOKEN is pasted once, kept in sessionStorage, and every API call
 * re-checks it server-side.
 *
 * Shows, honestly and without fabrication:
 *   - all seven connection slots: configured/missing, pool status, cooldown
 *   - last check / last success timestamps and sanitized failure categories
 *   - per-line account info from the lightweight provider check (no streams)
 *   - the sanitized failover history (channel, line, time, reason)
 *   - manual health check + refresh controls
 *
 * No username, password, or credential-bearing URL is ever displayed —
 * the API cannot emit them and this view would not render them anyway.
 */
import { useCallback, useEffect, useState } from "react"
import {
  ArrowLeft,
  RefreshCw,
  Radio,
  ShieldCheck,
  ShieldAlert,
  Clock,
  Users,
  Activity,
  HeartPulse,
  Ban,
  Timer,
  CalendarClock,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { navigate } from "@/lib/router"

const TOKEN_KEY = "streamplay:admin-token"

interface AccountInfo {
  ok: boolean
  status?: string
  error?: string
  expiry?: string | null
  isTrial?: boolean
  maxConnections?: number | null
  activeConnections?: number | null
  checkedAt: string
}

interface LineSnapshot {
  id: number
  status: "unknown" | "ok" | "cooldown" | "dead" | "unconfigured"
  lastCheckAt: string | null
  lastOkAt: string | null
  lastErrorCategory: string | null
  cooldownRemainingSec: number
  consecutiveFailures: number
  activeLeases: number
  maxConn: number | null
  failoverCount: number
  label?: string | null
  activeFrom?: string | null
  account: AccountInfo | null
}

interface PoolEvent {
  at: string
  channelId: string
  line: number | null
  action: string
  category: string | null
  detail?: string
}

interface PoolStatus {
  providerConfigured: boolean
  configuredCount: number
  missing: number[]
  healthCheckRunning: boolean
  ingested: number
  lines: LineSnapshot[]
  events: PoolEvent[]
  checkedAt: string
  note?: string
}

const CATEGORY_LABELS: Record<string, string> = {
  auth_invalid: "Invalid credentials",
  account_banned: "Line banned",
  account_expired: "Line expired",
  region_locked: "Region-restricted",
  content_gone: "Channel offline",
  connections_full: "Connection slots full",
  upstream_error: "Upstream error",
  timeout: "Timed out",
  unreachable: "Unreachable",
  unknown: "Unknown error",
  invalid_token: "Bad media token",
}

function categoryLabel(c: string | null): string {
  if (!c) return "—"
  return CATEGORY_LABELS[c] ?? c
}

function statusBadge(l: LineSnapshot) {
  if (l.status === "unconfigured") {
    return (
      <span className="flex items-center gap-1.5 font-medium text-muted-foreground">
        <Ban className="h-3.5 w-3.5" /> Not configured
      </span>
    )
  }
  if (l.status === "dead") {
    return (
      <span className="flex items-center gap-1.5 font-medium text-red-400">
        <ShieldAlert className="h-3.5 w-3.5" /> Retired
      </span>
    )
  }
  if (l.status === "cooldown") {
    return (
      <span className="flex items-center gap-1.5 font-medium text-amber-400">
        <Timer className="h-3.5 w-3.5" /> Cooldown {l.cooldownRemainingSec > 0 ? `${l.cooldownRemainingSec}s` : ""}
      </span>
    )
  }
  if (l.status === "ok") {
    return (
      <span className="flex items-center gap-1.5 font-medium text-emerald-400">
        <ShieldCheck className="h-3.5 w-3.5" /> Healthy
      </span>
    )
  }
  return (
    <span className="flex items-center gap-1.5 font-medium text-sky-300/80">
      <Activity className="h-3.5 w-3.5" /> Awaiting check
    </span>
  )
}

function formatExpiry(iso: string | null | undefined): string {
  if (!iso) return "unlimited"
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })
}

function timeAgo(iso: string | null): string {
  if (!iso) return "—"
  const ms = Date.now() - new Date(iso).getTime()
  if (Number.isNaN(ms)) return "—"
  const s = Math.max(0, Math.floor(ms / 1000))
  if (s < 60) return `${s}s ago`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  return `${Math.floor(h / 24)}d ago`
}

export function ViewIptv() {
  const [token, setToken] = useState("")
  const [tokenInput, setTokenInput] = useState("")
  const [authed, setAuthed] = useState<boolean | null>(null)
  const [notConfigured, setNotConfigured] = useState(false)
  const [status, setStatus] = useState<PoolStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [, setTick] = useState(0)

  // re-render every second so cooldown countdowns stay live
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 1000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    const saved = sessionStorage.getItem(TOKEN_KEY)
    if (saved) {
      setToken(saved)
      setAuthed(true)
    }
  }, [])

  const call = useCallback(async (t: string, method: "GET" | "POST") => {
    if (!t) return
    setBusy(true)
    try {
      const res = await fetch("/api/admin/iptv", {
        method,
        headers: { Authorization: `Bearer ${t}`, ...(method === "POST" ? { "Content-Type": "application/json" } : {}) },
        ...(method === "POST" ? { body: JSON.stringify({ action: "health-check" }) } : {}),
      })
      if (res.status === 401) {
        sessionStorage.removeItem(TOKEN_KEY)
        setToken("")
        setAuthed(false)
        return
      }
      const data = (await res.json()) as PoolStatus
      setStatus(data)
      setNotConfigured(data.providerConfigured === false)
      setAuthed(true)
      if (method === "POST") toast.success("Health check complete")
    } catch {
      toast.error("Could not reach the pool status endpoint")
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    if (authed && token) void call(token, "GET")
  }, [authed, token, call])

  const submitToken = (e: React.FormEvent) => {
    e.preventDefault()
    const t = tokenInput.trim()
    if (!t) return
    sessionStorage.setItem(TOKEN_KEY, t)
    setToken(t)
    setAuthed(true)
  }

  // ---------- token gate ----------
  if (authed === false || !token) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center px-5">
        <ShieldAlert className="mb-4 h-10 w-10 text-amber-400" />
        <h1 className="text-xl font-bold">Operator access</h1>
        <p className="mt-2 text-center text-sm text-muted-foreground">
          {notConfigured
            ? "ADMIN_TOKEN is not configured on the server — the panel is locked by design."
            : "Paste the admin token to view the connection pool."}
        </p>
        <form onSubmit={submitToken} className="mt-5 flex w-full gap-2">
          <Input
            type="password"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder="ADMIN_TOKEN"
            className="flex-1"
          />
          <Button type="submit">Unlock</Button>
        </form>
        <Button variant="ghost" onClick={() => navigate("/admin")} className="mt-6 gap-2 text-muted-foreground">
          <ArrowLeft className="h-4 w-4" /> Back to admin
        </Button>
      </div>
    )
  }

  const lines = status?.lines ?? []
  const okLines = lines.filter((l) => l.status === "ok").length
  const healthyAccounts = lines.filter((l) => l.account?.ok)
  const totalMax = healthyAccounts.reduce((n, l) => n + (l.account?.maxConnections ?? 0), 0)
  const totalActive = healthyAccounts.reduce((n, l) => n + (l.account?.activeConnections ?? 0), 0)
  const configuredTotal = status?.providerConfigured ? 7 : 0

  return (
    <div className="mx-auto max-w-6xl px-5 pb-10 pt-24 md:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Radio className="h-6 w-6 text-sky-400" /> Connection pool
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Seven authorized lines · automatic failover · credentials stay server-side, never displayed
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => navigate("/admin")} className="gap-2 rounded-full border-white/15 bg-white/5">
            <ArrowLeft className="h-4 w-4" /> Admin
          </Button>
          <Button
            variant="outline"
            onClick={() => void call(token, "POST")}
            disabled={busy || status?.healthCheckRunning}
            className="gap-1.5"
          >
            <HeartPulse className={cn("h-3.5 w-3.5", busy && "animate-pulse")} />
            {status?.healthCheckRunning ? "Checking…" : "Run health check"}
          </Button>
          <Button variant="outline" onClick={() => void call(token, "GET")} disabled={busy} className="gap-1.5">
            <RefreshCw className={cn("h-3.5 w-3.5", busy && "animate-spin")} /> Refresh
          </Button>
        </div>
      </div>

      {status === null ? (
        <div className="rounded-xl border border-white/10 bg-white/5 p-6 text-sm text-muted-foreground">
          {busy ? "Loading pool status…" : "No data yet."}
        </div>
      ) : (
        <>
          {/* summary cards */}
          <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-white/10 bg-white/5 p-5">
              <p className="text-xs uppercase tracking-wider text-muted-foreground">Configured slots</p>
              <p className="mt-1 text-2xl font-bold">
                {status.configuredCount}
                <span className="text-base font-normal text-muted-foreground"> / {configuredTotal}</span>
              </p>
              {status.missing.length > 0 && (
                <p className="mt-1 text-xs text-amber-400/90">Missing: slot {status.missing.join(", ")}</p>
              )}
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 p-5">
              <p className="text-xs uppercase tracking-wider text-muted-foreground">Healthy lines</p>
              <p className="mt-1 text-2xl font-bold text-emerald-400">{okLines}</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 p-5">
              <p className="text-xs uppercase tracking-wider text-muted-foreground">Provider connections</p>
              <p className="mt-1 flex items-center gap-2 text-2xl font-bold">
                <Users className="h-5 w-5 text-sky-400" /> {totalActive}
                <span className="text-base font-normal text-muted-foreground">/ {totalMax || "?"} in use</span>
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 p-5">
              <p className="text-xs uppercase tracking-wider text-muted-foreground">Pool channels in catalog</p>
              <p className="mt-1 text-2xl font-bold text-sky-400">{status.ingested.toLocaleString()}</p>
            </div>
          </div>

          {status.note && (
            <div className="mb-4 rounded-xl border border-amber-400/25 bg-amber-400/10 p-4 text-sm text-amber-200">
              {status.note}
            </div>
          )}

          {/* seven slot cards */}
          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {lines.map((l) => (
              <div key={l.id} className="rounded-xl border border-white/10 bg-white/5 p-4">
                <div className="flex items-center justify-between">
                  <p className="font-mono text-xs font-semibold tracking-widest text-white/70">
                    LINE {l.id}
                    {l.label && (
                      <span className="ml-2 rounded bg-white/10 px-1.5 py-0.5 font-sans text-[10px] font-normal tracking-normal text-white/80">
                        {l.label}
                      </span>
                    )}
                  </p>
                  {l.maxConn != null && (
                    <span className="rounded-full bg-white/5 px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
                      {l.activeLeases}/{l.maxConn} slot{l.maxConn === 1 ? "" : "s"}
                    </span>
                  )}
                </div>
                <div className="mt-2">{statusBadge(l)}</div>
                {l.activeFrom && !l.account?.ok && (
                  <p className="mt-1.5 text-xs text-sky-300">
                    <CalendarClock className="mr-1 inline h-3 w-3" /> Scheduled activation {l.activeFrom}
                  </p>
                )}
                {l.account && (
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    Panel: <span className={l.account.ok ? "text-emerald-300" : "text-red-300"}>
                      {l.account.ok ? (l.account.status ?? "Active") : categoryLabel(l.account.error ?? null)}
                    </span>
                  </p>
                )}
                {l.account?.ok && (
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    <Clock className="mr-1 inline h-3 w-3" /> Expires {formatExpiry(l.account.expiry)} · Conn{" "}
                    {l.account.activeConnections ?? 0}/{l.account.maxConnections ?? "?"}
                  </p>
                )}
                <p className="mt-1.5 text-[11px] text-muted-foreground/70">
                  Last check {timeAgo(l.lastCheckAt)} · Last OK {timeAgo(l.lastOkAt)}
                </p>
                {l.lastErrorCategory && l.status !== "ok" && (
                  <p className="mt-1 text-[11px] text-amber-300/90">
                    Last failure: {categoryLabel(l.lastErrorCategory)}
                    {l.consecutiveFailures > 1 ? ` (×${l.consecutiveFailures})` : ""}
                  </p>
                )}
                {l.failoverCount > 0 && (
                  <p className="mt-0.5 text-[11px] text-muted-foreground/70">Failovers away from this line: {l.failoverCount}</p>
                )}
              </div>
            ))}
          </div>

          {/* failover history */}
          <div className="overflow-hidden rounded-xl border border-white/10">
            <div className="border-b border-white/10 bg-white/5 px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Failover & event history (sanitized)
            </div>
            <div className="max-h-80 overflow-y-auto elegant-scroll">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-left text-xs uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-2">Time</th>
                    <th className="px-4 py-2">Channel</th>
                    <th className="px-4 py-2">Line</th>
                    <th className="px-4 py-2">Event</th>
                    <th className="px-4 py-2">Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {status.events.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-muted-foreground">
                        No failover events recorded on this server instance yet.
                      </td>
                    </tr>
                  )}
                  {status.events.map((e, i) => (
                    <tr key={`${e.at}-${i}`} className="border-b border-white/5 last:border-0">
                      <td className="whitespace-nowrap px-4 py-2 font-mono text-xs text-muted-foreground">
                        {new Date(e.at).toLocaleTimeString()}
                      </td>
                      <td className="px-4 py-2 font-mono text-xs">{e.channelId || "—"}</td>
                      <td className="px-4 py-2 font-mono text-xs">{e.line ?? "—"}</td>
                      <td className="px-4 py-2">
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 text-xs font-medium",
                            e.action === "failover" && "bg-amber-400/10 text-amber-300",
                            e.action === "marked-dead" && "bg-red-400/10 text-red-300",
                            e.action === "cooldown" && "bg-sky-400/10 text-sky-300",
                            e.action === "reported" && "bg-purple-400/10 text-purple-300",
                            e.action === "health" && "bg-emerald-400/10 text-emerald-300",
                            e.action === "released" && "bg-white/5 text-muted-foreground"
                          )}
                        >
                          {e.action}
                        </span>
                      </td>
                      <td className="px-4 py-2 text-xs text-muted-foreground">
                        {categoryLabel(e.category)}
                        {e.detail ? ` — ${e.detail}` : ""}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
            Playback failover is automatic and bounded: transient failures (timeouts, upstream errors, full
            connection slots) move the viewer to the next eligible line — at most 3 lines per request. Region
            restrictions (403/451) and offline channels are reported to the viewer instead of cycled. Lines that
            fail authorization (banned / expired / invalid) are retired until a health check clears them. Health
            checks use the provider account endpoint only — they never open video streams, so they never consume
            connection slots. Snapshot from{" "}
            {status.checkedAt ? new Date(status.checkedAt).toLocaleTimeString() : "—"} (per-server-instance state).
          </p>
        </>
      )}
    </div>
  )
}
