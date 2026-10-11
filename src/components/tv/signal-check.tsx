"use client"

import { useEffect, useState } from "react"
import { ThumbsDown, ThumbsUp } from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { castVote, fetchHealth, getDeviceId, type HealthSummary } from "@/lib/health"

/**
 * Signal check — community stream-health voting.
 * Renders nothing until /api/health reports the feature as enabled
 * (i.e. Supabase env vars are set AND supabase/schema.sql has been run).
 */
export function SignalCheck({ channelId }: { channelId: string }) {
  const [summary, setSummary] = useState<HealthSummary | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const ac = new AbortController()
    setSummary(null)
    fetchHealth(channelId, getDeviceId(), ac.signal)
      .then(setSummary)
      .catch(() => setSummary({ enabled: false, up: 0, down: 0, my: null }))
    return () => ac.abort()
  }, [channelId])

  if (!summary?.enabled) return null

  const total = summary.up + summary.down
  const pct = total > 0 ? Math.round((summary.up / total) * 100) : null

  const vote = async (choice: "up" | "down") => {
    if (busy) return
    setBusy(true)
    // optimistic update
    const prev = summary
    const next = { ...prev, my: choice }
    if (prev.my && prev.my !== choice) {
      next[prev.my] = Math.max(0, next[prev.my] - 1)
    }
    if (prev.my !== choice) next[choice] = next[choice] + 1
    setSummary(next)
    try {
      const res = await castVote(channelId, getDeviceId(), choice)
      if (typeof res.up === "number" && typeof res.down === "number") {
        setSummary({ enabled: true, up: res.up, down: res.down, my: res.my ?? choice })
      }
      toast.success(
        choice === "up" ? "Thanks — signal reported as working" : "Thanks — signal reported as broken"
      )
    } catch {
      setSummary(prev) // roll back
      toast.error("Could not record your report — try again")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-2xl glass px-5 py-3.5">
      <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.28em] text-white/45">
        Signal report
      </span>

      <div className="flex items-center gap-2">
        <button
          onClick={() => vote("up")}
          disabled={busy}
          aria-label="Report this stream as working"
          aria-pressed={summary.my === "up"}
          className={cn(
            "flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-all active:scale-95 disabled:opacity-60",
            summary.my === "up"
              ? "border border-emerald-400/40 bg-emerald-400/15 text-emerald-300"
              : "glass text-white/70 hover:bg-white/10 hover:text-white"
          )}
        >
          <ThumbsUp className={cn("h-3.5 w-3.5", summary.my === "up" && "fill-emerald-300")} />
          Works
        </button>
        <button
          onClick={() => vote("down")}
          disabled={busy}
          aria-label="Report this stream as broken"
          aria-pressed={summary.my === "down"}
          className={cn(
            "flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-all active:scale-95 disabled:opacity-60",
            summary.my === "down"
              ? "border border-rose-400/40 bg-rose-500/15 text-rose-300"
              : "glass text-white/70 hover:bg-white/10 hover:text-white"
          )}
        >
          <ThumbsDown className={cn("h-3.5 w-3.5", summary.my === "down" && "fill-rose-300")} />
          Broken
        </button>
      </div>

      <div className="ml-auto flex items-center gap-2.5">
        {pct === null ? (
          <span className="text-xs text-muted-foreground/80">
            Be the first to report this signal
          </span>
        ) : (
          <>
            <div className="h-1.5 w-24 overflow-hidden rounded-full bg-white/10">
              <div
                className={cn(
                  "h-full rounded-full transition-all duration-500",
                  pct >= 60 ? "bg-emerald-400/80" : pct >= 30 ? "bg-amber-400/80" : "bg-rose-500/80"
                )}
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="font-mono text-xs text-white/70">
              {pct}% <span className="text-white/35">of {total} report{total === 1 ? "" : "s"}</span>
            </span>
          </>
        )}
      </div>
    </div>
  )
}
