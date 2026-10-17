"use client"

/**
 * StreamPlay Admin Login — Supabase email + password (signInWithPassword).
 *
 * Replaces the retired ADMIN_TOKEN paste gate. Signing in proves WHO the
 * user is; administrator access is granted only after the server verifies
 * the admin_roles table (GET /api/admin/session). A valid login without an
 * admin role lands in the honest "not an administrator" state.
 *
 * No credentials are ever hardcoded, prefilled or suggested here.
 */

import { useState, type FormEvent } from "react"
import { Eye, EyeOff, Loader2, LogOut, ShieldAlert, ShieldCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { supabaseAuth, authConfigured } from "@/lib/auth/supabase"
import type { AdminSessionState } from "@/lib/auth/admin-client"

interface AdminLoginProps {
  state: AdminSessionState
  email?: string | null
  onSignedIn: () => void
  onSignOut: () => Promise<void>
}

const ERRORS: Record<string, string> = {
  invalid_credentials: "Incorrect email or password.",
  "Invalid login credentials": "Incorrect email or password.",
  email_not_confirmed: "This email has not been confirmed yet. Confirm it in Supabase → Authentication → Users.",
  over_request_rate_limit: "Too many attempts. Wait a moment and try again.",
  "Email rate limit exceeded": "Too many attempts. Wait a moment and try again.",
}

function errorText(raw: string): string {
  if (ERRORS[raw]) return ERRORS[raw]
  if (/invalid.*credentials/i.test(raw)) return ERRORS.invalid_credentials
  if (/confirm/i.test(raw)) return ERRORS.email_not_confirmed
  if (/rate/i.test(raw)) return ERRORS.over_request_rate_limit
  return raw || "Sign-in failed. Please try again."
}

export function AdminLogin({ state, email, onSignedIn, onSignOut }: AdminLoginProps) {
  const [emailAddr, setEmailAddr] = useState("")
  const [password, setPassword] = useState("")
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    setError(null)
    setBusy(true)
    try {
      const sb = supabaseAuth()
      if (!sb) {
        setError("Supabase authentication is not configured on this deployment.")
        return
      }
      const { error: err } = await sb.auth.signInWithPassword({
        email: emailAddr.trim(),
        password,
      })
      if (err) {
        setError(errorText(err.message))
        return
      }
      setPassword("")
      onSignedIn()
    } catch {
      setError("Could not reach the authentication service. Check your connection.")
    } finally {
      setBusy(false)
    }
  }

  if (state === "unauthorized") {
    return (
      <Gate>
        <div className="mb-4 flex items-center gap-2 text-white">
          <ShieldAlert className="h-5 w-5 text-amber-400" />
          <h1 className="text-lg font-bold">Not an administrator</h1>
        </div>
        <p className="mb-4 text-[13px] leading-relaxed text-white/70">
          You are signed in{email ? <> as <span className="font-semibold text-white">{email}</span></> : null}, but
          this account has no StreamPlay admin role, so the dashboard stays locked. Administrator access is granted
          exclusively by a <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[11px]">super_admin</code>{" "}
          entry in the Supabase <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[11px]">admin_roles</code>{" "}
          table — signing in alone never grants it.
        </p>
        <Button
          variant="outline"
          onClick={() => void onSignOut()}
          className="h-10 w-full rounded-full border-white/15 bg-white/5"
        >
          <LogOut className="mr-2 h-4 w-4" /> Sign out
        </Button>
      </Gate>
    )
  }

  if (state === "unconfigured") {
    return (
      <Gate>
        <div className="mb-4 flex items-center gap-2 text-white">
          <ShieldAlert className="h-5 w-5 text-amber-400" />
          <h1 className="text-lg font-bold">Admin authentication not configured</h1>
        </div>
        <p className="text-[13px] leading-relaxed text-white/70">
          This deployment is missing the Supabase configuration required for administrator sign-in
          (<code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[11px]">SUPABASE_URL</code> /{" "}
          <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[11px]">SUPABASE_ANON_KEY</code> server
          variables, or a reachable auth service). Configure them and reload this page. See{" "}
          <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[11px]">supabase/schema-admin-roles.sql</code>{" "}
          for the full setup.
        </p>
      </Gate>
    )
  }

  return (
    <Gate>
      <div className="mb-1 flex items-center gap-2 text-white">
        <ShieldCheck className="h-5 w-5 text-emerald-400" />
        <h1 className="text-lg font-bold">StreamPlay Admin Login</h1>
      </div>
      <p className="mb-4 text-[13px] leading-relaxed text-white/70">
        Sign in with your Supabase administrator email and password. Sessions are managed by Supabase Auth; every
        dashboard action is re-verified on the server.
      </p>
      <form onSubmit={submit} className="space-y-3">
        <div>
          <label htmlFor="admin-email" className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-white/60">
            Email
          </label>
          <Input
            id="admin-email"
            type="email"
            required
            autoComplete="username"
            value={emailAddr}
            onChange={(e) => setEmailAddr(e.target.value)}
            placeholder="you@example.com"
            className="h-11 rounded-xl border-white/10 bg-white/5"
          />
        </div>
        <div>
          <label htmlFor="admin-password" className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-white/60">
            Password
          </label>
          <div className="relative">
            <Input
              id="admin-password"
              type={show ? "text" : "password"}
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="h-11 rounded-xl border-white/10 bg-white/5 pr-11"
            />
            <button
              type="button"
              onClick={() => setShow((s) => !s)}
              aria-label={show ? "Hide password" : "Show password"}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-white/50 transition-colors hover:text-white"
            >
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {error && (
          <p role="alert" className="rounded-lg border border-[#f12c5138] bg-[#ee0a3b1f] px-3 py-2 text-[12px] leading-relaxed text-[#ff8fa3]">
            {error}
          </p>
        )}

        <Button
          type="submit"
          disabled={busy}
          className="h-11 w-full rounded-xl bg-[#f0093a] font-bold hover:bg-[#d30734] disabled:opacity-60"
        >
          {busy ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Signing in…
            </>
          ) : (
            "Sign In"
          )}
        </Button>
      </form>
      {!authConfigured() && (
        <p className="mt-3 text-[11px] leading-relaxed text-amber-300/90">
          Note: Supabase env vars are not visible to this browser session — sign-in will only work on a deployment
          with Supabase configured.
        </p>
      )}
    </Gate>
  )
}

function Gate({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md flex-col justify-center px-5 pb-10 pt-24">
      <div className="rounded-2xl glass p-6">{children}</div>
    </div>
  )
}
