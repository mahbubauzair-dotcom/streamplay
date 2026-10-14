"use client"

/**
 * StreamPlay free-account dialog — sign in, create account (Google /
 * email+password / phone OTP), forgot password. Accounts are free; no
 * payment or plan messaging anywhere.
 *
 * Security notes:
 * - Passwords go straight to Supabase Auth (never stored app-side).
 * - Sign-up responses are deliberately generic to prevent account
 *   enumeration ("check your inbox" whether or not the address existed).
 * - Phone uses the provider's documented OTP flow only — no invented
 *   phone+password scheme.
 * - The dialog never collects OTP/passwords inside the player itself; the
 *   login-reminder modal links here.
 */
import { useCallback, useEffect, useRef, useState } from "react"
import { Loader2, Mail, Phone, X } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { supabaseAuth, authConfigured, safeNextPath } from "@/lib/auth/supabase"
import { onOpenAuthDialog, type AuthIntent } from "@/lib/auth/use-auth"
import { cn } from "@/lib/utils"

type Mode = "signin" | "signup" | "phone" | "forgot"
type Notice = { kind: "info" | "error" | "success"; text: string } | null

const GOOGLE_SVG = (
  <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden>
    <path
      fill="#4285F4"
      d="M23.5 12.3c0-.9-.1-1.7-.2-2.5H12v4.8h6.5c-.3 1.5-1.1 2.8-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.9z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3c-1.1.7-2.5 1.2-4 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1C3.3 21.3 7.3 24 12 24z"
    />
    <path fill="#FBBC05" d="M5.3 14.3c-.3-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3V6.6H1.3C.5 8.2 0 10 0 12s.5 3.8 1.3 5.4l4-3.1z" />
    <path
      fill="#EA4335"
      d="M12 4.8c1.8 0 3.3.6 4.6 1.8L20 3.1C18 1.2 15.2 0 12 0 7.3 0 3.3 2.7 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z"
    />
  </svg>
)

function friendlyAuthError(msg: string): string {
  const m = msg.toLowerCase()
  if (m.includes("invalid login credentials")) return "Incorrect email or password."
  if (m.includes("email not confirmed")) return "Please confirm your email first — check your inbox."
  if (m.includes("over_request_rate_limit") || m.includes("rate limit"))
    return "Too many attempts. Please wait a minute and try again."
  if (m.includes("phone not found") || m.includes("sms") || m.includes("phone provider"))
    return "Phone sign-in isn't available right now. Please use email or Google."
  if (m.includes("phone")) return "That phone number couldn't be verified. Please check it and try again."
  if (m.includes("otp") || m.includes("token")) return "That code is invalid or expired. Please request a new one."
  if (m.includes("password") && m.includes("short")) return "Passwords need at least 6 characters."
  if (m.includes("signup") || m.includes("signups not allowed"))
    return "New registrations are temporarily disabled. Please try again later."
  if (m.includes("user already registered")) return "An account with this email already exists — try signing in instead."
  if (m.includes("reset")) return "Couldn't send the reset email. Please check the address and try again."
  return "Something went wrong. Please try again."
}

export function AuthDialogHost() {
  const [open, setOpen] = useState(false)
  const [intent, setIntent] = useState<AuthIntent>("signin")
  const [intentDetail, setIntentDetail] = useState<string | undefined>(undefined)

  useEffect(() => {
    return onOpenAuthDialog((i, d) => {
      setIntent(i)
      setIntentDetail(d)
      setOpen(true)
    })
  }, [])

  const close = useCallback(() => setOpen(false), [])

  return (
    <AuthDialog
      open={open}
      onOpenChange={(o) => (o ? setOpen(true) : close())}
      intent={intent}
      intentDetail={intentDetail}
    />
  )
}

export function AuthDialog({
  open,
  onOpenChange,
  intent = "signin",
  intentDetail,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  intent?: AuthIntent
  intentDetail?: string
}) {
  const [mode, setMode] = useState<Mode>(intent === "signup" ? "signup" : "signin")
  const [notice, setNotice] = useState<Notice>(null)
  const [busy, setBusy] = useState(false)

  // reset per-open state during render (React's recommended pattern — avoids
  // setState-in-effect cascades): when `open` flips, re-derive form state
  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setMode(intent === "signup" ? "signup" : "signin")
      setNotice(
        intent === "reminder"
          ? { kind: "info", text: intentDetail ?? "Sign in to keep watching — it's free." }
          : null
      )
      setBusy(false)
    }
  }

  // email form
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  // phone form
  const [phone, setPhone] = useState("")
  const [otp, setOtp] = useState("")
  const [otpSent, setOtpSent] = useState(false)
  const [resendIn, setResendIn] = useState(0)
  const resendTimer = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    if (resendIn <= 0) {
      if (resendTimer.current) clearInterval(resendTimer.current)
      return
    }
    resendTimer.current = setInterval(() => setResendIn((n) => Math.max(0, n - 1)), 1000)
    return () => {
      if (resendTimer.current) clearInterval(resendTimer.current)
    }
  }, [resendIn])

  const reset = () => {
    setNotice(null)
    setPassword("")
    setConfirm("")
    setOtp("")
  }

  const switchMode = (m: Mode) => {
    setMode(m)
    reset()
  }

  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)

  // ---------- flows ----------

  const signInWithGoogle = async () => {
    const sb = supabaseAuth()
    if (!sb) return
    setBusy(true)
    const next = safeNextPath(location.pathname + location.search)
    const { error } = await sb.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
    })
    if (error) {
      setNotice({ kind: "error", text: friendlyAuthError(error.message) })
      setBusy(false)
    }
    // on success the browser redirects to /auth/callback
  }

  const signUpWithEmail = async (e: React.FormEvent) => {
    e.preventDefault()
    const sb = supabaseAuth()
    if (!sb) return
    if (!validEmail) {
      setNotice({ kind: "error", text: "Please enter a valid email address." })
      return
    }
    if (password.length < 6) {
      setNotice({ kind: "error", text: "Passwords need at least 6 characters." })
      return
    }
    if (password !== confirm) {
      setNotice({ kind: "error", text: "Passwords don't match." })
      return
    }
    setBusy(true)
    // Anti-enumeration: same friendly response whether the address is new or
    // already registered. Supabase only sends the confirmation link for
    // genuinely new addresses.
    const { error } = await sb.auth.signUp({ email, password })
    if (error) {
      const m = error.message.toLowerCase()
      if (m.includes("already registered")) {
        setNotice({
          kind: "info",
          text: "Check your inbox — if this address isn't registered yet, we've sent a confirmation link. Otherwise try signing in.",
        })
      } else {
        setNotice({ kind: "error", text: friendlyAuthError(error.message) })
      }
    } else {
      reset()
      setNotice({
        kind: "success",
        text: "Check your inbox to confirm your account, then sign in.",
      })
      setMode("signin")
    }
    setBusy(false)
  }

  const signInWithEmail = async (e: React.FormEvent) => {
    e.preventDefault()
    const sb = supabaseAuth()
    if (!sb) return
    if (!validEmail || !password) {
      setNotice({ kind: "error", text: "Enter your email and password." })
      return
    }
    setBusy(true)
    const { error } = await sb.auth.signInWithPassword({ email, password })
    if (error) {
      setNotice({ kind: "error", text: friendlyAuthError(error.message) })
    } else {
      setOpenFalse()
    }
    setBusy(false)
  }

  const sendPhoneOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    const sb = supabaseAuth()
    if (!sb) return
    if (!/^\+[1-9]\d{6,15}$/.test(phone)) {
      setNotice({ kind: "error", text: "Enter your number with country code, e.g. +923001234567." })
      return
    }
    if (resendIn > 0) return
    setBusy(true)
    const { error } = await sb.auth.signInWithOtp({ phone })
    if (error) {
      setNotice({ kind: "error", text: friendlyAuthError(error.message) })
    } else {
      setOtpSent(true)
      setResendIn(60)
      setNotice({ kind: "info", text: "We sent you a 6-digit code by SMS." })
    }
    setBusy(false)
  }

  const verifyPhoneOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    const sb = supabaseAuth()
    if (!sb) return
    if (!/^\d{6}$/.test(otp)) {
      setNotice({ kind: "error", text: "Enter the 6-digit code from the SMS." })
      return
    }
    setBusy(true)
    const { error } = await sb.auth.verifyOtp({ phone, token: otp, type: "sms" })
    if (error) {
      setNotice({ kind: "error", text: friendlyAuthError(error.message) })
    } else {
      setOpenFalse()
    }
    setBusy(false)
  }

  const sendReset = async (e: React.FormEvent) => {
    e.preventDefault()
    const sb = supabaseAuth()
    if (!sb) return
    if (!validEmail) {
      setNotice({ kind: "error", text: "Please enter a valid email address." })
      return
    }
    setBusy(true)
    const { error } = await sb.auth.resetPasswordForEmail(email, {
      redirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(safeNextPath(location.pathname))}`,
    })
    // Deliberately identical messaging whether or not the address exists.
    setNotice({
      kind: "success",
      text: error
        ? friendlyAuthError(error.message)
        : "If that address has an account, a reset link is on its way.",
    })
    setBusy(false)
  }

  // close + let the onAuthStateChange listeners refresh the UI
  const setOpenFalse = () => {
    reset()
    onOpenChange(false)
  }

  const configured = authConfigured()

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[420px] gap-0 rounded-2xl border-white/10 bg-[#1b1d27] p-0 text-white">
        <DialogHeader className="px-6 pb-1 pt-6">
          <DialogTitle className="text-lg font-bold">
            {mode === "forgot"
              ? "Reset your password"
              : intent === "reminder"
                ? "Sign in to StreamPlay"
                : mode === "signup"
                  ? "Create your free account"
                  : "Welcome back"}
          </DialogTitle>
          <DialogDescription className="text-xs text-white/55">
            {mode === "forgot"
              ? "We'll email you a secure reset link."
              : intent === "reminder"
                ? "Your account is free — no payments, no plans."
                : "Free forever. No payments, no plans."}
          </DialogDescription>
          <button
            onClick={() => onOpenChange(false)}
            aria-label="Close"
            className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full text-white/50 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </DialogHeader>

        <div className="max-h-[70svh] overflow-y-auto px-6 pb-6 elegant-scroll">
          {!configured ? (
            <div className="rounded-xl border border-amber-400/25 bg-amber-400/10 p-4 text-sm text-amber-200">
              Sign-in isn&apos;t configured on this deployment yet. The administrator needs to connect
              Supabase Auth (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY) to enable free accounts.
            </div>
          ) : (
            <>
              {/* Google */}
              <Button
                type="button"
                variant="outline"
                onClick={signInWithGoogle}
                disabled={busy}
                className="mb-4 h-11 w-full gap-2.5 rounded-xl border-white/15 bg-white/5 text-sm font-medium text-white hover:bg-white/10 hover:text-white"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : GOOGLE_SVG}
                Continue with Google
              </Button>

              {mode !== "forgot" && (
                <div className="mb-4 flex items-center gap-3 text-[11px] uppercase tracking-wider text-white/35">
                  <span className="h-px flex-1 bg-white/10" /> or {mode === "phone" ? "your phone" : "email"}{" "}
                  <span className="h-px flex-1 bg-white/10" />
                </div>
              )}

              {/* notice */}
              {notice && (
                <div
                  className={cn(
                    "mb-4 rounded-xl border p-3 text-xs leading-relaxed",
                    notice.kind === "error" && "border-red-400/30 bg-red-400/10 text-red-200",
                    notice.kind === "success" && "border-emerald-400/30 bg-emerald-400/10 text-emerald-200",
                    notice.kind === "info" && "border-sky-400/30 bg-sky-400/10 text-sky-200"
                  )}
                  role="status"
                >
                  {notice.text}
                </div>
              )}

              {/* email sign in */}
              {mode === "signin" && (
                <form onSubmit={signInWithEmail} className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="auth-email" className="text-xs text-white/60">
                      Email
                    </Label>
                    <Input
                      id="auth-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="h-11 rounded-xl border-white/10 bg-white/5 text-white placeholder:text-white/30"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="auth-pass" className="text-xs text-white/60">
                        Password
                      </Label>
                      <button
                        type="button"
                        onClick={() => switchMode("forgot")}
                        className="text-xs text-[#ff688d] hover:underline"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <Input
                      id="auth-pass"
                      type="password"
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="h-11 rounded-xl border-white/10 bg-white/5 text-white placeholder:text-white/30"
                    />
                  </div>
                  <Button type="submit" disabled={busy} className="h-11 w-full rounded-xl bg-gradient-to-r from-[#E5093A] to-[#C20442] text-sm font-semibold text-white">
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
                    Sign in
                  </Button>
                </form>
              )}

              {/* email sign up */}
              {mode === "signup" && (
                <form onSubmit={signUpWithEmail} className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="auth-email-n" className="text-xs text-white/60">
                      Email
                    </Label>
                    <Input
                      id="auth-email-n"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="h-11 rounded-xl border-white/10 bg-white/5 text-white placeholder:text-white/30"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="auth-pass-n" className="text-xs text-white/60">
                      Password
                    </Label>
                    <Input
                      id="auth-pass-n"
                      type="password"
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 6 characters"
                      className="h-11 rounded-xl border-white/10 bg-white/5 text-white placeholder:text-white/30"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="auth-pass-c" className="text-xs text-white/60">
                      Confirm password
                    </Label>
                    <Input
                      id="auth-pass-c"
                      type="password"
                      autoComplete="new-password"
                      value={confirm}
                      onChange={(e) => setConfirm(e.target.value)}
                      placeholder="Repeat your password"
                      className="h-11 rounded-xl border-white/10 bg-white/5 text-white placeholder:text-white/30"
                    />
                  </div>
                  <Button type="submit" disabled={busy} className="h-11 w-full rounded-xl bg-gradient-to-r from-[#E5093A] to-[#C20442] text-sm font-semibold text-white">
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
                    Create free account
                  </Button>
                </form>
              )}

              {/* phone OTP */}
              {mode === "phone" && !otpSent && (
                <form onSubmit={sendPhoneOtp} className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="auth-phone" className="text-xs text-white/60">
                      Phone number (with country code)
                    </Label>
                    <Input
                      id="auth-phone"
                      type="tel"
                      autoComplete="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+923001234567"
                      className="h-11 rounded-xl border-white/10 bg-white/5 text-white placeholder:text-white/30"
                    />
                  </div>
                  <Button type="submit" disabled={busy || resendIn > 0} className="h-11 w-full rounded-xl bg-gradient-to-r from-[#E5093A] to-[#C20442] text-sm font-semibold text-white">
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Phone className="h-4 w-4" />}
                    {resendIn > 0 ? `Resend code in ${resendIn}s` : "Send me a code"}
                  </Button>
                </form>
              )}
              {mode === "phone" && otpSent && (
                <form onSubmit={verifyPhoneOtp} className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="auth-otp" className="text-xs text-white/60">
                      6-digit code
                    </Label>
                    <Input
                      id="auth-otp"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      value={otp}
                      onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      placeholder="123456"
                      className="h-11 rounded-xl border-white/10 bg-white/5 text-center font-mono text-lg tracking-[0.4em] text-white placeholder:text-white/30"
                    />
                  </div>
                  <Button type="submit" disabled={busy} className="h-11 w-full rounded-xl bg-gradient-to-r from-[#E5093A] to-[#C20442] text-sm font-semibold text-white">
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    Verify and sign in
                  </Button>
                  <button
                    type="button"
                    onClick={(e) => void sendPhoneOtp(e)}
                    disabled={resendIn > 0 || busy}
                    className="w-full text-center text-xs text-[#ff688d] hover:underline disabled:text-white/30"
                  >
                    {resendIn > 0 ? `Resend code in ${resendIn}s` : "Send a new code"}
                  </button>
                </form>
              )}

              {/* forgot password */}
              {mode === "forgot" && (
                <form onSubmit={sendReset} className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="auth-email-r" className="text-xs text-white/60">
                      Email
                    </Label>
                    <Input
                      id="auth-email-r"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="h-11 rounded-xl border-white/10 bg-white/5 text-white placeholder:text-white/30"
                    />
                  </div>
                  <Button type="submit" disabled={busy} className="h-11 w-full rounded-xl bg-gradient-to-r from-[#E5093A] to-[#C20442] text-sm font-semibold text-white">
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    Send reset link
                  </Button>
                </form>
              )}

              {/* mode switcher */}
              {mode !== "forgot" && (
                <div className="mt-4 flex items-center justify-between text-xs text-white/50">
                  {mode === "signin" ? (
                    <>
                      <button type="button" onClick={() => switchMode("signup")} className="text-[#ff688d] hover:underline">
                        Create a free account
                      </button>
                      <button type="button" onClick={() => switchMode("phone")} className="flex items-center gap-1 hover:text-white">
                        <Phone className="h-3 w-3" /> Use phone
                      </button>
                    </>
                  ) : mode === "signup" ? (
                    <>
                      <button type="button" onClick={() => switchMode("signin")} className="text-[#ff688d] hover:underline">
                        I already have an account
                      </button>
                      <button type="button" onClick={() => switchMode("phone")} className="flex items-center gap-1 hover:text-white">
                        <Phone className="h-3 w-3" /> Use phone
                      </button>
                    </>
                  ) : (
                    <>
                      <button type="button" onClick={() => switchMode("signin")} className="text-[#ff688d] hover:underline">
                        Sign in instead
                      </button>
                      <button type="button" onClick={() => switchMode("signup")} className="hover:text-white">
                        Create account
                      </button>
                    </>
                  )}
                </div>
              )}
              {mode === "forgot" && (
                <button
                  type="button"
                  onClick={() => switchMode("signin")}
                  className="mt-4 text-xs text-[#ff688d] hover:underline"
                >
                  Back to sign in
                </button>
              )}

              {/* legal */}
              <p className="mt-5 border-t border-white/10 pt-4 text-[11px] leading-relaxed text-white/40">
                By continuing you agree to our{" "}
                <a href="/terms-of-service/" target="_blank" rel="noreferrer" className="underline hover:text-white/70">
                  Terms of Service
                </a>{" "}
                and{" "}
                <a href="/privacy-policy/" target="_blank" rel="noreferrer" className="underline hover:text-white/70">
                  Privacy Policy
                </a>
                . Accounts are free — we&apos;ll never ask for payment.
              </p>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
