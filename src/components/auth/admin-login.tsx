"use client"

/**
 * StreamPlay admin sign-in card — Supabase email + password.
 *
 * Handles every honest state of the admin gate:
 *   - restoring: brief spinner while the session is restored
 *   - not configured: the deployment lacks Supabase auth env (setup steps)
 *   - denied: valid Supabase account WITHOUT an admin_roles row — says so,
 *     never pretends the panel is "locked" mysteriously
 *   - sign-in form: email + password (show/hide), inline error, loading
 *
 * Authorization itself is server-side on every API call (admin_roles); this
 * card is only the front door.
 */

import { useState } from "react"
import { Eye, EyeOff, Loader2, ShieldAlert, ShieldCheck } from "lucide-react"

export interface AdminLoginProps {
  phase: "restoring" | "signed-out" | "signed-in"
  email: string | null
  denied: boolean
  authReady: boolean
  signIn: (email: string, password: string) => Promise<string | null>
  signOut: () => Promise<void>
  title?: string
  subtitle?: string
}

export function AdminLoginCard(props: AdminLoginProps) {
  const { phase, email, denied, authReady, signIn, signOut, title, subtitle } = props

  // ---- restoring ----
  if (phase === "restoring") {
    return (
      <Shell>
        <div className="flex items-center gap-3 py-6 text-white/80">
          <Loader2 className="h-5 w-5 animate-spin text-[#ed1747]" />
          <span className="text-sm">Restoring session…</span>
        </div>
      </Shell>
    )
  }

  // ---- auth not configured on this deployment ----
  if (!authReady) {
    return (
      <Shell>
        <div className="mb-4 flex items-center gap-2 text-white">
          <ShieldAlert className="h-5 w-5 text-amber-400" />
          <h1 className="text-lg font-bold">Admin authentication not configured</h1>
        </div>
        <p className="text-[13px] leading-relaxed text-white/70">
          This deployment has no Supabase auth environment set. Add{" "}
          <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[11px]">NEXT_PUBLIC_SUPABASE_URL</code>{" "}
          and{" "}
          <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[11px]">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>{" "}
          in Vercel and redeploy, then create your admin account with{" "}
          <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[11px]">supabase/sql/setup_admin.sql</code>.
        </p>
      </Shell>
    )
  }

  // ---- signed in, but no admin role ----
  if (denied) {
    return (
      <Shell>
        <div className="mb-4 flex items-center gap-2 text-white">
          <ShieldAlert className="h-5 w-5 text-amber-400" />
          <h1 className="text-lg font-bold">No admin access</h1>
        </div>
        <p className="text-[13px] leading-relaxed text-white/70">
          You are signed in as{" "}
          <span className="font-semibold text-white">{email ?? "an unknown account"}</span>, but
          this account has no entry in the{" "}
          <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[11px]">admin_roles</code>{" "}
          table, so every admin API rejects it. Ask a super admin to add your user ID, then retry.
        </p>
        <button
          type="button"
          onClick={() => void signOut()}
          className="mt-5 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-sm text-white/80 transition hover:bg-white/10"
        >
          Sign out
        </button>
      </Shell>
    )
  }

  // ---- sign-in form ----
  return (
    <SignInForm
      signIn={signIn}
      title={title}
      subtitle={subtitle}
    />
  )
}

function SignInForm({
  signIn,
  title,
  subtitle,
}: {
  signIn: (email: string, password: string) => Promise<string | null>
  title?: string
  subtitle?: string
}) {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [showPw, setShowPw] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    setError(null)
    if (!email.trim() || !password) {
      setError("Enter your email and password.")
      return
    }
    setBusy(true)
    const err = await signIn(email.trim(), password)
    setBusy(false)
    if (err) setError(err)
  }

  return (
    <Shell>
      <div className="mb-1 flex items-center gap-2 text-white">
        <ShieldCheck className="h-5 w-5 text-[#ed1747]" />
        <h1 className="text-lg font-bold">{title ?? "StreamPlay Admin"}</h1>
      </div>
      <p className="mb-5 text-[13px] leading-relaxed text-white/60">
        {subtitle ?? "Sign in with your admin account to continue. Access is verified server-side on every request."}
      </p>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="admin-email" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-white/50">
            Email
          </label>
          <input
            id="admin-email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="admin@example.com"
            className="h-11 w-full rounded-xl border border-white/10 bg-white/5 px-3.5 text-sm text-white placeholder:text-white/35 outline-none transition focus:border-[#ed1747]/60 focus:bg-white/[0.07]"
          />
        </div>
        <div>
          <label htmlFor="admin-password" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-white/50">
            Password
          </label>
          <div className="relative">
            <input
              id="admin-password"
              type={showPw ? "text" : "password"}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••"
              className="h-11 w-full rounded-xl border border-white/10 bg-white/5 px-3.5 pr-11 text-sm text-white placeholder:text-white/35 outline-none transition focus:border-[#ed1747]/60 focus:bg-white/[0.07]"
            />
            <button
              type="button"
              onClick={() => setShowPw((v) => !v)}
              aria-label={showPw ? "Hide password" : "Show password"}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-white/45 transition hover:text-white"
            >
              {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {error ? (
          <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[13px] text-red-300">
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={busy}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#ed1747] text-sm font-bold text-white shadow-[0_6px_22px_rgba(237,23,71,0.25)] transition hover:bg-[#d10f3b] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </Shell>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-[80vh] max-w-md flex-col justify-center px-5 py-10">
      <div className="rounded-2xl border border-white/10 bg-[#0a1728]/90 p-6 shadow-[0_10px_40px_rgba(0,0,0,0.4)] backdrop-blur">
        {children}
      </div>
    </div>
  )
}
