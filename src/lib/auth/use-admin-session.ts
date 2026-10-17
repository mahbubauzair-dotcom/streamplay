"use client"

/**
 * Admin session — Supabase email/password sign-in for the admin area.
 *
 * The browser never decides anything: this hook only RESTORES the session
 * and PROBES /api/admin/whoami so the UI can show honest states. Every
 * admin API call re-verifies the access token server-side against the
 * `admin_roles` table (see src/lib/admin-auth.ts) — a stolen or stale token
 * in the browser grants nothing.
 *
 * States surfaced to the UI:
 *   restoring    — session restore + role probe in flight
 *   signed-out   — show the sign-in card (authReady=false → honest
 *                  "auth not configured" panel instead)
 *   signed-in    — email + role known; `denied` means the Supabase account
 *                  has no admin_roles row (UI shows a clear no-access panel)
 */

import { useCallback, useEffect, useRef, useState } from "react"
import { supabaseAuth, authConfigured } from "@/lib/auth/supabase"
import type { Session } from "@supabase/supabase-js"

export type AdminRole = "admin" | "super_admin"

export interface AdminSessionState {
  phase: "restoring" | "signed-out" | "signed-in"
  email: string | null
  role: AdminRole | null
  /** Signed in to Supabase but has no admin_roles row (whoami 401). */
  denied: boolean
  /** Supabase auth env present on this deployment. */
  authReady: boolean
  authHeaders: () => Record<string, string>
}

export function useAdminSession(): AdminSessionState & {
  signIn: (email: string, password: string) => Promise<string | null>
  signOut: () => Promise<void>
  refreshIdentity: () => Promise<void>
} {
  const [phase, setPhase] = useState<"restoring" | "signed-out" | "signed-in">("restoring")
  const [email, setEmail] = useState<string | null>(null)
  const [role, setRole] = useState<AdminRole | null>(null)
  const [denied, setDenied] = useState(false)
  const [authReady] = useState(() => authConfigured())
  const sessionRef = useRef<Session | null>(null)
  const probingRef = useRef(false)

  const authHeaders = useCallback((): Record<string, string> => {
    const token = sessionRef.current?.access_token
    return token ? { Authorization: `Bearer ${token}` } : {}
  }, [])

  const probeIdentity = useCallback(async () => {
    if (probingRef.current) return
    probingRef.current = true
    try {
      const headers: Record<string, string> = sessionRef.current?.access_token
        ? { Authorization: `Bearer ${sessionRef.current.access_token}` }
        : {}
      const res = await fetch("/api/admin/whoami", { headers })
      if (res.ok) {
        const data = (await res.json()) as { email?: string | null; role?: AdminRole }
        setEmail(data.email ?? sessionRef.current?.user.email ?? null)
        setRole(data.role ?? null)
        setDenied(false)
        setPhase("signed-in")
      } else {
        // valid Supabase account without an admin_roles row (or expired token)
        setRole(null)
        setDenied(true)
        setPhase("signed-in")
      }
    } catch {
      // network hiccup: keep restored session but show unknown role
      setPhase(sessionRef.current ? "signed-in" : "signed-out")
    } finally {
      probingRef.current = false
    }
  }, [])

  // restore session once + subscribe to changes (other tabs, expiry, sign-out)
  useEffect(() => {
    if (!authReady) {
      setPhase("signed-out")
      return
    }
    const sb = supabaseAuth()
    if (!sb) {
      setPhase("signed-out")
      return
    }
    let cancelled = false
    void (async () => {
      const { data } = await sb.auth.getSession()
      if (cancelled) return
      sessionRef.current = data.session
      if (data.session) {
        setEmail(data.session.user.email ?? null)
        void probeIdentity()
      } else {
        setPhase("signed-out")
      }
    })()
    const { data: sub } = sb.auth.onAuthStateChange((event, session) => {
      if (cancelled) return
      sessionRef.current = session
      if (event === "SIGNED_OUT" || !session) {
        setEmail(null)
        setRole(null)
        setDenied(false)
        setPhase("signed-out")
      } else if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
        setEmail(session.user.email ?? null)
        void probeIdentity()
      }
    })
    return () => {
      cancelled = true
      sub.subscription.unsubscribe()
    }
  }, [authReady, probeIdentity])

  const signIn = useCallback(
    async (email: string, password: string): Promise<string | null> => {
      const sb = supabaseAuth()
      if (!sb) return "Authentication is not configured on this deployment."
      const { error } = await sb.auth.signInWithPassword({ email, password })
      if (error) return friendlyAdminError(error.message)
      // onAuthStateChange triggers probeIdentity
      return null
    },
    []
  )

  const signOut = useCallback(async () => {
    const sb = supabaseAuth()
    await sb?.auth.signOut()
    sessionRef.current = null
    setEmail(null)
    setRole(null)
    setDenied(false)
    setPhase("signed-out")
  }, [])

  const refreshIdentity = useCallback(async () => {
    await probeIdentity()
  }, [probeIdentity])

  return {
    phase,
    email,
    role,
    denied,
    authReady,
    authHeaders,
    signIn,
    signOut,
    refreshIdentity,
  }
}

/** Map Supabase auth errors to short, honest admin-facing copy. */
function friendlyAdminError(msg: string): string {
  const m = msg.toLowerCase()
  if (m.includes("invalid login credentials")) return "Incorrect email or password."
  if (m.includes("email not confirmed")) return "Please confirm your email first — check your inbox."
  if (m.includes("over_request_rate_limit") || m.includes("rate limit"))
    return "Too many attempts. Please wait a minute and try again."
  if (m.includes("timeout") || m.includes("fetch")) return "Could not reach the sign-in service. Try again."
  return "Sign-in failed. Please try again."
}
