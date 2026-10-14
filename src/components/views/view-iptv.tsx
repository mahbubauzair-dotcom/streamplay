"use client"

/**
 * IPTV line status panel (/admin/iptv, formerly #/admin/iptv) — operator
 * view over the PlayBeat Xtream line. Same token gate as the other admin
 * panels: the ADMIN_TOKEN is pasted once, kept in sessionStorage, and every
 * API call re-checks it server-side.
 *
 * Shows, honestly and without fabrication:
 *   - whether the server env has the line configured at all
 *   - live line status straight from the panel's player_api (Active/Banned/
 *     Invalid/expiry/connections), fetched on demand — never cached client-side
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
  status?: string
  error?: string
  expiry?: string | null
  isTrial?: boolean
  maxConnections?: number | null
  activeConnections?: number | null
  categories?: number | null
}

interface IptvStatus {
  configured: boolean
  ingested: number
  account?: AccountInfo
  checkedAt?: string
  note?: string
}

function formatExpiry(iso: string | null | undefined): string {
  if (!iso) return "unlimited"
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })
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

  const acct = status?.account

  return (
    <div className="mx-auto max-w-5xl px-5 pb-10 pt-24 md:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Radio className="h-6 w-6 text-sky-400" /> IPTV line status
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            PlayBeat Xtream line · live check against the panel API · credentials stay server-side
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
          {busy ? "Checking line…" : "No data yet."}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {/* account card */}
          <div className="rounded-xl border border-white/10 bg-white/5 p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Line account</h2>
              {acct?.ok ? (
                <span className="flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-400">
                  <ShieldCheck className="h-3.5 w-3.5" /> {acct.status ?? "Active"}
                </span>
              ) : (
                <span className="flex items-center gap-1.5 rounded-full bg-red-500/15 px-2.5 py-0.5 text-xs font-medium text-red-400">
                  <ShieldAlert className="h-3.5 w-3.5" /> {acct?.status ?? acct?.error ?? "unavailable"}
                </span>
              )}
            </div>
            <dl className="space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <dt className="flex items-center gap-2 text-muted-foreground"><Clock className="h-3.5 w-3.5" /> Expires</dt>
                <dd className="font-medium">{acct?.ok ? formatExpiry(acct.expiry) : "—"}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="flex items-center gap-2 text-muted-foreground"><Users className="h-3.5 w-3.5" /> Connections</dt>
                <dd className="font-medium">
                  {acct?.ok ? `${acct.activeConnections ?? 0} / ${acct.maxConnections ?? "?"} in use` : "—"}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-muted-foreground">Live categories on panel</dt>
                <dd className="font-medium">{acct?.categories ?? "—"}</dd>
              </div>
              {acct && !acct.ok && acct.error && (
                <p className="pt-1 text-xs text-red-400/90">
                  Panel said: <code className="rounded bg-black/30 px-1">{acct.error}</code>
                  {acct.error === "USER_BAN" && " — unban this line in the reseller panel."}
                  {acct.error === "not_configured" && " — set XTREAM_HOST / XTREAM_USER / XTREAM_PASS."}
                </p>
              )}
            </dl>
          </div>

          {/* catalog card */}
          <div className="rounded-xl border border-white/10 bg-white/5 p-5">
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted-foreground">Catalog ingest</h2>
            <dl className="space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <dt className="text-muted-foreground">Line channels in catalog</dt>
                <dd className="text-lg font-bold text-sky-400">{status.ingested.toLocaleString()}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-muted-foreground">Playback route</dt>
                <dd className="font-medium">relay proxy · creds hidden</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-muted-foreground">Last checked</dt>
                <dd className="font-medium">
                  {status.checkedAt ? new Date(status.checkedAt).toLocaleTimeString() : "—"}
                </dd>
              </div>
            </dl>
            {status.note && <p className="mt-3 text-xs text-amber-400/90">{status.note}</p>}
            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
              The line allows {acct?.maxConnections ?? 1} concurrent viewer
              {(acct?.maxConnections ?? 1) === 1 ? "" : "s"} — public playback is limited until more lines
              are provisioned.
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
