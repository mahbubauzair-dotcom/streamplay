import { createBrowserClient } from "@supabase/ssr"
import type { SupabaseClient } from "@supabase/supabase-js"

/**
 * StreamPlay free-account authentication — Supabase Auth (browser side).
 *
 * The same Supabase project that backs stream-health votes doubles as the
 * identity provider (Google OAuth, email/password, phone OTP). Only the
 * project URL and the PUBLIC anon key are used here — both are designed to
 * be public; row access is governed by RLS, and no service role key ever
 * reaches the browser.
 */

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

export function authConfigured(): boolean {
  return Boolean(URL && ANON)
}

let cached: SupabaseClient | null = null

/** Shared browser auth client (null when auth env is not configured). */
export function supabaseAuth(): SupabaseClient | null {
  if (!URL || !ANON) return null
  if (!cached) cached = createBrowserClient(URL, ANON)
  return cached
}

/** In-app path that survives sign-in (never an external URL). */
export function safeNextPath(path: string | null | undefined): string {
  if (path && path.startsWith("/") && !path.startsWith("//")) return path
  return "/"
}
