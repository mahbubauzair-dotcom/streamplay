"use client"

import { useCallback, useEffect, useState } from "react"
import { authConfigured, supabaseAuth } from "./supabase"

/**
 * Admin session — Supabase Auth (browser side) + SERVER-verified role.
 *
 * The Supabase browser client owns the session (secure storage, refresh,
 * restoration across reloads). Role verification is NEVER done from client
 * metadata: useAdminSession() asks GET /api/admin/session, which validates
 * the access token against Supabase Auth and looks up the admin_roles table
 * server-side (see src/lib/admin-auth.ts + supabase/schema-admin-roles.sql).
 */

export type AdminRole = "admin" | "super_admin"

export type AdminSessionState =
  | "loading"
  | "unconfigured"
  | "signed-out"
  | "unauthorized"
  | "ready"

export interface AdminSession {
  state: AdminSessionState
  role: AdminRole | null
  email: string | null
  /** Re-run verification (e.g. right after a successful sign-in). */
  refresh: () => void
  signOut: () => Promise<void>
}

export function useAdminSession(): AdminSession {
  const [state, setState] = useState<AdminSessionState>("loading")
  const [role, setRole] = useState<AdminRole | null>(null)
  const [email, setEmail] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    const sb = supabaseAuth()
    if (!authConfigured() || !sb) {
      const t = window.setTimeout(() => setState("unconfigured"), 0)
      return () => window.clearTimeout(t)
    }
    let alive = true

    const verify = async () => {
      try {
        const { data: sessionData } = await sb.auth.getSession()
        if (!alive) return
        const token = sessionData.session?.access_token
        if (!token) {
          setState("signed-out")
          setRole(null)
          setEmail(null)
          return
        }
        const res = await fetch("/api/admin/session", {
          headers: { Authorization: `Bearer ${token}` },
        })
        if (!alive) return
        if (res.status === 403) {
          setState("unauthorized")
          setRole(null)
          return
        }
        if (res.status === 503) {
          setState("unconfigured")
          return
        }
        if (!res.ok) {
          setState("signed-out")
          setRole(null)
          return
        }
        const session = (await res.json()) as { role: AdminRole; email: string | null }
        setRole(session.role)
        setEmail(session.email)
        setState("ready")
      } catch {
        if (alive) setState("signed-out")
      }
    }

    void verify()

    const { data: sub } = sb.auth.onAuthStateChange((event) => {
      if (!alive) return
      if (event === "SIGNED_OUT") {
        setState("signed-out")
        setRole(null)
        setEmail(null)
      } else if (event === "SIGNED_IN") {
        setTick((t) => t + 1)
      }
    })

    return () => {
      alive = false
      sub.subscription.unsubscribe()
    }
  }, [tick])

  const refresh = useCallback(() => setTick((t) => t + 1), [])

  const signOut = useCallback(async () => {
    await supabaseAuth()?.auth.signOut()
    setRole(null)
    setEmail(null)
    setState("signed-out")
  }, [])

  return { state, role, email, refresh, signOut }
}

/**
 * fetch() wrapper for admin APIs — attaches the CURRENT Supabase access
 * token. 401/403 responses are always meaningful (server-enforced), and the
 * caller decides how to surface them.
 */
export async function adminFetch(input: string, init?: RequestInit): Promise<Response> {
  const sb = supabaseAuth()
  let token: string | null = null
  if (sb) {
    try {
      const { data } = await sb.auth.getSession()
      token = data.session?.access_token ?? null
    } catch {
      token = null
    }
  }
  const headers = new Headers(init?.headers)
  headers.set("Authorization", `Bearer ${token ?? ""}`)
  return fetch(input, { ...init, headers })
}
