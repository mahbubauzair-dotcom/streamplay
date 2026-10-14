"use client"

import { useCallback, useEffect, useState } from "react"
import type { User } from "@supabase/supabase-js"
import { authConfigured, supabaseAuth } from "./supabase"

/**
 * Auth state hook — session user + sign-out.
 * All heavy lifting (token refresh, persistence, OAuth) is Supabase Auth;
 * this hook only exposes state to the UI.
 */

export function useAuth() {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(authConfigured())

  useEffect(() => {
    const sb = supabaseAuth()
    if (!sb) {
      setLoading(false)
      return
    }
    let alive = true
    sb.auth
      .getUser()
      .then(({ data }) => {
        if (alive) {
          setUser(data.user ?? null)
          setLoading(false)
        }
      })
      .catch(() => {
        if (alive) setLoading(false)
      })
    const { data: sub } = sb.auth.onAuthStateChange((_event, session) => {
      if (alive) setUser(session?.user ?? null)
    })
    return () => {
      alive = false
      sub.subscription.unsubscribe()
    }
  }, [])

  const signOut = useCallback(async () => {
    const sb = supabaseAuth()
    if (!sb) return
    await sb.auth.signOut()
    setUser(null)
  }, [])

  return { user, loading, configured: authConfigured(), signOut }
}

// ---------------------------------------------------------------------------
// One-shot auth dialog opener (custom event — avoids context plumbing)
// ---------------------------------------------------------------------------

export type AuthIntent = "signin" | "signup" | "reminder"

export function openAuthDialog(intent: AuthIntent = "signin", detail?: string): void {
  window.dispatchEvent(new CustomEvent("sp:open-auth", { detail: { intent, detail } }))
}

export function onOpenAuthDialog(handler: (intent: AuthIntent, detail?: string) => void): () => void {
  const fn = (e: Event) => {
    const d = (e as CustomEvent<{ intent?: AuthIntent; detail?: string }>).detail ?? {}
    handler(d.intent ?? "signin", d.detail)
  }
  window.addEventListener("sp:open-auth", fn)
  return () => window.removeEventListener("sp:open-auth", fn)
}
