"use client"

/**
 * Login reminder after continuous playback.
 *
 * - The timer counts ONLY genuine watch time: it ticks while the video
 *   element reports playing (readyState >= 3, not paused, not ended), so
 *   loading and paused time never count toward the threshold.
 * - Default threshold is 7 minutes, configurable server-side between 5 and
 *   10 minutes (STREAMPLAY_LOGIN_REMINDER_SECONDS, clamped to 300–600).
 * - One reminder per browser session (sessionStorage) — never repeated
 *   during the same playback session.
 * - Behavior after the threshold is configurable server-side:
 *     Option A (default): remind and let playback continue.
 *     Option B: pause playback and ask the user to sign in. Cancelling or
 *       signing in cleanly resumes; playback state is never corrupted.
 * - Never asks for a password or OTP inside the player — all flows are
 *   delegated to the shared secure auth dialog / OAuth redirect.
 * - Signed-in users never see it. Free accounts, always.
 */
import { useEffect, useRef, useState } from "react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { supabaseAuth, authConfigured } from "@/lib/auth/supabase"
import { openAuthDialog } from "@/lib/auth/use-auth"
import { useAuth } from "@/lib/auth/use-auth"

const SESSION_KEY = "streamplay:reminder-shown"

interface AppConfig {
  reminder: { seconds: number; mode: "A" | "B" }
  authConfigured: boolean
}

let cachedConfig: AppConfig | null = null

async function loadAppConfig(): Promise<AppConfig | null> {
  if (cachedConfig) return cachedConfig
  try {
    const res = await fetch("/api/app-config", { cache: "no-store" })
    if (!res.ok) return null
    cachedConfig = (await res.json()) as AppConfig
    return cachedConfig
  } catch {
    return null
  }
}

export function LoginReminder({ videoRef }: { videoRef: React.RefObject<HTMLVideoElement | null> }) {
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  const [pausedByUs, setPausedByUs] = useState(false)
  const [modeB, setModeB] = useState(false)
  const watchSeconds = useRef(0)
  const tick = useRef<ReturnType<typeof setInterval> | null>(null)
  const openedRef = useRef(false)
  // set when Option B paused the video; sign-in (or dismissal) resumes it
  const resumeOnAuth = useRef(false)

  // render-phase adjustment (React-recommended): when the user transitions
  // from signed-out to signed-in, drop the pause flag without an effect cascade
  const [prevUser, setPrevUser] = useState(user)
  if (user !== prevUser) {
    setPrevUser(user)
    if (user && pausedByUs) setPausedByUs(false)
  }

  // resume playback after auth restored the session (Option B only)
  useEffect(() => {
    if (user && resumeOnAuth.current) {
      resumeOnAuth.current = false
      videoRef.current?.play().catch(() => {})
    }
  }, [user])

  useEffect(() => {
    let alive = true
    void (async () => {
      const cfg = await loadAppConfig()
      if (!alive) return
      if (!cfg || !cfg.authConfigured) return
      setModeB(cfg.reminder.mode === "B")
      const threshold = cfg.reminder.seconds

      tick.current = setInterval(() => {
        if (openedRef.current) return
        if (typeof sessionStorage !== "undefined" && sessionStorage.getItem(SESSION_KEY)) return
        const v = videoRef.current
        // count only genuine playback: no loading, no pausing
        const genuinelyPlaying = v && !v.paused && !v.ended && v.readyState >= 3
        if (!genuinelyPlaying) return
        watchSeconds.current += 1
        if (watchSeconds.current >= threshold) {
          openedRef.current = true
          try {
            sessionStorage.setItem(SESSION_KEY, "1")
          } catch {
            /* private mode */
          }
          if (cfg.reminder.mode === "B") {
            v.pause()
            setPausedByUs(true)
            resumeOnAuth.current = true
          }
          setOpen(true)
        }
      }, 1000)
    })()
    return () => {
      alive = false
      if (tick.current) clearInterval(tick.current)
    }
  }, [])

  const signInWithGoogle = async () => {
    const sb = supabaseAuth()
    if (!sb) return
    const next = location.pathname + location.search
    await sb.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
    })
  }

  const dismiss = () => {
    setOpen(false)
    if (pausedByUs) {
      // cancelling authentication must never corrupt playback — resume cleanly
      resumeOnAuth.current = false
      videoRef.current?.play().catch(() => {})
      setPausedByUs(false)
    }
  }

  if (!authConfigured()) return null

  return (
    <Dialog open={open && !user} onOpenChange={(o) => (!o ? dismiss() : undefined)}>
      <DialogContent className="max-w-[400px] gap-0 rounded-2xl border-white/10 bg-[#1b1d27] p-0 text-white">
        <DialogHeader className="px-6 pb-2 pt-6">
          <DialogTitle className="text-lg font-bold">Enjoying StreamPlay?</DialogTitle>
          <DialogDescription className="text-xs leading-relaxed text-white/60">
            Sign in free to keep your place, favorites and settings across visits. No payments, no
            plans — accounts are always free.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2 px-6 pb-6">
          <Button
            onClick={() => void signInWithGoogle()}
            className="h-11 w-full rounded-xl bg-white text-sm font-semibold text-[#1b1d27] hover:bg-white/90"
          >
            Continue with Google
          </Button>
          <Button
            onClick={() => {
              dismiss()
              openAuthDialog("reminder", "Create a free account to keep watching — it's free.")
            }}
            variant="outline"
            className="h-11 w-full rounded-xl border-white/15 bg-white/5 text-sm font-medium text-white hover:bg-white/10 hover:text-white"
          >
            Sign up with email
          </Button>
          <Button
            onClick={() => {
              dismiss()
              openAuthDialog("reminder", "Sign in with your phone — we'll text you a code.")
            }}
            variant="outline"
            className="h-11 w-full rounded-xl border-white/15 bg-white/5 text-sm font-medium text-white hover:bg-white/10 hover:text-white"
          >
            Use phone sign-in
          </Button>
          <Button
            onClick={() => {
              dismiss()
              openAuthDialog("reminder", "Sign in to your existing StreamPlay account.")
            }}
            variant="ghost"
            className="h-10 w-full rounded-xl text-xs text-white/60 hover:bg-white/5 hover:text-white"
          >
            I already have an account
          </Button>
          <button
            onClick={dismiss}
            className="w-full pt-1 text-center text-[11px] text-white/40 hover:text-white/70"
          >
            {modeB ? "Not now — resume playback" : "Not now — keep watching"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
