"use client"

/**
 * Admin streams panel (#/admin/streams) — one-click unlist/restore for
 * takedown handling. Token-gated: the operator pastes the ADMIN_TOKEN once
 * (kept in sessionStorage); every API call re-checks it server-side, so the
 * panel is only ever a convenience view — enforcement is entirely in the API.
 *
 * If ADMIN_TOKEN is not configured server-side the panel honestly says so
 * instead of pretending.
 */
import { useCallback, useEffect, useState } from "react"
import { Eye, EyeOff, Gauge, Radio, RefreshCw, Search, ShieldCheck } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ChannelCard } from "@/components/tv/channel-card"
import { navigate } from "@/lib/router"
import type { ChannelListItem } from "@/lib/types"

const TOKEN_KEY = "streamplay:admin-token"

interface AdminItem extends ChannelListItem {
  flag?: { ok: boolean; active: boolean; reason?: string; checkedAt: string }
}

export function ViewAdmin() {
  const [token, setToken] = useState("")
  const [authed, setAuthed] = useState<boolean | null>(null)
  const [q, setQ] = useState("")
  const [items, setItems] = useState<AdminItem[] | null>(null)
  const [total, setTotal] = useState(0)
  const [busy, setBusy] = useState<string | null>(null)
  const [notConfigured, setNotConfigured] = useState(false)

  useEffect(() => {
    const saved = sessionStorage.getItem(TOKEN_KEY)
    if (saved) {
      setToken(saved)
      setAuthed(true)
    }
  }, [])

  const search = useCallback(
    async (query: string, t: string) => {
      if (!t) return
      setItems(null)
      try {
        const res = await fetch(`/api/admin/streams?q=${encodeURIComponent(query)}&limit=40`, {
          headers: { Authorization: `Bearer ${t}` },
        })
        if (res.status === 401) {
          const data = (await res.json().catch(() => ({}))) as { configured?: boolean }
          if (data.configured === false) {
            setNotConfigured(true)
            setAuthed(false)
            return
          }
          sessionStorage.removeItem(TOKEN_KEY)
          setAuthed(false)
          toast.error("Invalid admin token")
          return
        }
        if (!res.ok) throw new Error(`admin ${res.status}`)
        const data = (await res.json()) as {
          items: AdminItem[]
          total: number
          flags: Record<string, AdminItem["flag"]>
        }
        setItems(data.items.map((c) => ({ ...c, flag: data.flags[c.id] })))
        setTotal(data.total)
        setNotConfigured(false)
        setAuthed(true)
        sessionStorage.setItem(TOKEN_KEY, t)
      } catch {
        toast.error("Admin API unavailable")
        setItems([])
      }
    },
    []
  )

  // initial load once a token exists
  useEffect(() => {
    if (authed && token && items === null) void search(q, token)
  }, [authed, token])

  const act = async (channelId: string, action: "unlist" | "restore") => {
    setBusy(channelId)
    try {
      const res = await fetch("/api/admin/streams", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ channelId, action }),
      })
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string }
        throw new Error(data.error ?? `${res.status}`)
      }
      toast.success(action === "unlist" ? "Channel unlisted" : "Channel restored")
      setItems((prev) =>
        prev?.map((c) =>
          c.id === channelId
            ? { ...c, flag: { ...(c.flag ?? { ok: !c.flag?.ok, checkedAt: new Date().toISOString() }), active: action === "restore" } }
            : c
        )
      )
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Action failed")
    } finally {
      setBusy(null)
    }
  }

  // ---- login gate ----
  if (!authed) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-md flex-col justify-center px-5 pb-10 pt-24">
        <div className="rounded-2xl glass p-6">
          <div className="mb-4 flex items-center gap-2 text-white">
            <ShieldCheck className="h-5 w-5 text-emerald-400" />
            <h1 className="text-lg font-bold">Stream operator panel</h1>
          </div>
          {notConfigured ? (
            <p className="text-[13px] leading-relaxed text-white/70">
              The admin API is not configured on this deployment. Set the{" "}
              <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[11px]">ADMIN_TOKEN</code>{" "}
              environment variable in Vercel and redeploy, then reload this page.
            </p>
          ) : (
            <>
              <p className="mb-4 text-[13px] leading-relaxed text-white/70">
                Enter the operator token (<code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[11px]">ADMIN_TOKEN</code>) to manage stream listings.
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  void search(q, token)
                }}
                className="flex gap-2"
              >
                <Input
                  type="password"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="Admin token"
                  className="h-10 rounded-full border-white/10 bg-white/5"
                  aria-label="Admin token"
                />
                <Button type="submit" className="h-10 rounded-full bg-[#f0093a] px-5 hover:bg-[#d30734]">
                  Unlock
                </Button>
              </form>
            </>
          )}
        </div>
      </div>
    )
  }

  // ---- panel ----
  return (
    <div className="mx-auto max-w-7xl px-5 pb-10 pt-24 md:px-8">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <ShieldCheck className="h-6 w-6 text-emerald-400" /> Stream admin
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {items === null ? "Loading…" : `${total.toLocaleString()} channels · unlisted channels hidden from the public directory`}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => navigate("#/admin/seo")} className="rounded-full border-white/15 bg-white/5">
            <Gauge className="mr-2 h-4 w-4" /> SEO Audit
          </Button>
          <Button variant="outline" onClick={() => navigate("/admin/iptv")} className="rounded-full border-white/15 bg-white/5">
            <Radio className="mr-2 h-4 w-4" /> IPTV Line
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void search(q, token)}
            className="gap-1.5"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh flags
          </Button>
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          void search(q, token)
        }}
        className="mb-6 flex gap-2"
      >
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search channels by name…"
            className="h-11 rounded-full border-white/10 bg-white/5 pl-9"
            aria-label="Search channels"
          />
        </div>
        <Button type="submit" className="h-11 rounded-full bg-[#f0093a] px-6 hover:bg-[#d30734]">
          Search
        </Button>
      </form>

      {items === null ? (
        <div className="rounded-2xl glass py-24 text-center text-sm text-muted-foreground">Loading directory…</div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl glass py-24 text-center text-sm text-muted-foreground">No channels match.</div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {items.map((c) => (
            <div key={c.id} className="relative">
              <div className={c.flag?.active === false ? "opacity-45 grayscale" : ""}>
                <ChannelCard channel={c} />
              </div>
              <div className="mt-1.5 flex items-center gap-1.5">
                {c.flag?.active === false ? (
                  <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[9px] font-bold text-amber-300">
                    UNLISTED{c.flag?.reason ? ` · ${c.flag.reason}` : ""}
                  </span>
                ) : c.flag ? (
                  <span className="rounded-full bg-emerald-400/15 px-2 py-0.5 text-[9px] font-bold text-emerald-300">
                    OK
                  </span>
                ) : null}
                <div className="ml-auto flex gap-1">
                  {c.flag?.active === false ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy === c.id}
                      onClick={() => void act(c.id, "restore")}
                      className="h-7 gap-1 rounded-full px-2.5 text-[10px]"
                    >
                      <Eye className="h-3 w-3" /> Restore
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy === c.id}
                      onClick={() => void act(c.id, "unlist")}
                      className="h-7 gap-1 rounded-full px-2.5 text-[10px] hover:border-amber-400/40 hover:text-amber-300"
                    >
                      <EyeOff className="h-3 w-3" /> Unlist
                    </Button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
