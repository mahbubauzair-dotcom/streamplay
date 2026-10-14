"use client"

/**
 * IPTV line status panel (/admin/iptv) — operator view over the PlayBeat
 * Xtream line pool. Same token gate as the other admin panels: the
 * ADMIN_TOKEN is pasted once, kept in sessionStorage, and every API call
 * re-checks it server-side.
 *
 * Shows, honestly and without fabrication:
 *   - whether the server env has the pool configured at all
 *   - live status per line, straight from the panel's player_api (Active /
 *     Banned / Invalid / expiry / connections), fetched on demand
 *   - how many line channels are present in the public catalog
 */
import { useCallback, useEffect, useState } from "react"
import { ArrowLeft, RefreshCw, Radio, ShieldCheck, ShieldAlert, Clock, Users } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { navigate } from "@/lib/router"

const TOKEN_KEY = "streamplay:admin-token"

interface AccountInfo {
  ok: boolean
  user?: string
  status?: string
  error?: string
  expiry?: string | null
  isTrial?: boolean
  maxConnections?: number | null
  activeConnections?: number | null
}

interface IptvStatus {
  configured: boolean
  lines: number
  ingested: number
  accounts?: AccountInfo[]
  checkedAt?: string
  note?: string
}

function formatExpiry(iso: string | null | undefined): string {
  if (!iso) return "unlimited"
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })
}

function maskUser(user?: string): string {
  if (!user) return "—"
  if (user.length <= 4) return user
  return `${user.slice(0, 2)}…${user.slice(-2)}`
}

export function ViewIptv() {
  const [token, setToken] = useState("")
  const [tokenInput, setTokenInput] = useState("")
  const [authed, setAuthed] = useState<boolean | null>(null)
  const [notConfigured, setNotConfigured] = useState(false)
  const [status, setStatus] = useState<IptvStatus | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const saved = sessionStorage.getItem(TOKEN_KEY)
    if (saved) {
      setToken(saved)
      setAuthed(true)
    }
  }, [])

  const load = useCallback(async (t: string) => {
    if (!t) return
    setBusy(true)
    try {
      const res = await fetch("/api/admin/iptv", {
        headers: { Authorization: `Bearer ${t}` },
      })
      if (res.status === 401) {
        sessionStorage.removeItem(TOKEN_KEY)
        setToken("")
        setAuthed(false)
        const data = (await res.json().catch(() => ({}))) as { configured?: boolean }
        if (data.configured === false) setNotConfigured(true)
        return
      }
      const data = (await res.json()) as IptvStatus
      setStatus(data)
      setNotConfigured(data.configured === false)
      setAuthed(true)
    } catch {
      toast.error("Could not reach the IPTV status endpoint")
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    if (authed && token) void load(token)
  }, [authed, token, load])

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
            : "Paste the admin token to view the IPTV line status."}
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

  const accounts = status?.accounts ?? []
  const okLines = accounts.filter((a) => a.ok).length
  const totalMax = accounts.reduce((n, a) => n + (a.maxConnections ?? 0), 0)
  const totalActive = accounts.reduce((n, a) => n + (a.activeConnections ?? 0), 0)

  return (
    <div className="mx-auto max-w-5xl px-5 pb-10 pt-24 md:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Radio className="h-6 w-6 text-sky-400" /> IPTV line pool
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            PlayBeat Xtream lines · live check against the panel API · credentials stay server-side
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => navigate("/admin")} className="gap-2 rounded-full border-white/15 bg-white/5">
            <ArrowLeft className="h-4 w-4" /> Admin
          </Button>
          <Button variant="outline" onClick={() => void load(token)} disabled={busy} className="gap-1.5">
            <RefreshCw className={cn("h-3.5 w-3.5", busy && "animate-spin")} /> Refresh
          </Button>
        </div>
      </div>

      {status === null ? (
        <div className="rounded-xl border border-white/10 bg-white/5 p-6 text-sm text-muted-foreground">
          {busy ? "Checking lines…" : "No data yet."}
        </div>
      ) : (
        <>
          {/* summary cards */}
          <div className="mb-4 grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-white/10 bg-white/5 p-5">
              <p className="text-xs uppercase tracking-wider text-muted-foreground">Pool</p>
              <p className="mt-1 text-2xl font-bold">
                {okLines}
                <span className="text-base font-normal text-muted-foreground"> / {status.lines} lines OK</span>
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 p-5">
              <p className="text-xs uppercase tracking-wider text-muted-foreground">Viewer capacity</p>
              <p className="mt-1 flex items-center gap-2 text-2xl font-bold">
                <Users className="h-5 w-5 text-sky-400" /> {totalActive}
                <span className="text-base font-normal text-muted-foreground">/ {totalMax} in use</span>
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 p-5">
              <p className="text-xs uppercase tracking-wider text-muted-foreground">Catalog ingest</p>
              <p className="mt-1 text-2xl font-bold text-sky-400">{status.ingested.toLocaleString()}</p>
            </div>
          </div>

          {/* per-line table */}
          <div className="overflow-hidden rounded-xl border border-white/10">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-white/10 bg-white/5 text-left text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="px-4 py-3">Line</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Expires</th>
                  <th className="px-4 py-3">Connections</th>
                </tr>
              </thead>
              <tbody>
                {accounts.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-muted-foreground">
                      {status.note ?? "No lines configured."}
                    </td>
                  </tr>
                )}
                {accounts.map((a, i) => (
                  <tr key={a.user ?? i} className="border-b border-white/5 last:border-0">
                    <td className="px-4 py-3 font-mono text-xs">{maskUser(a.user)}</td>
                    <td className="px-4 py-3">
                      {a.ok ? (
                        <span className="flex items-center gap-1.5 font-medium text-emerald-400">
                          <ShieldCheck className="h-3.5 w-3.5" /> {a.status ?? "Active"}
                        </span>
                      ) : (
                        <span className="flex items-center gap-1.5 font-medium text-red-400">
                          <ShieldAlert className="h-3.5 w-3.5" /> {a.status ?? a.error ?? "unavailable"}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className="flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                        {a.ok ? formatExpiry(a.expiry) : "—"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {a.ok ? `${a.activeConnections ?? 0} / ${a.maxConnections ?? "?"}` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
            Capacity note: each line allows 1 concurrent viewer, so the pool serves about{" "}
            {Math.max(okLines, 0)} simultaneous streams. Channels map deterministically to lines
            (rotating daily) to spread load. Last checked{" "}
            {status.checkedAt ? new Date(status.checkedAt).toLocaleTimeString() : "—"}.
          </p>
        </>
      )}
    </div>
  )
}
