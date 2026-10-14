import { NextResponse } from "next/server"
import { reminderConfig } from "@/lib/reminder"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

/**
 * Public, secret-free client configuration:
 *  - login-reminder tuning (seconds clamped to the 5–10 minute window, and
 *    the post-reminder behavior: A = remind & keep playing, B = pause & ask)
 *  - whether free-account sign-in is configured on this deployment
 *
 * No provider, credential, or pool information is exposed here.
 */

export async function GET() {
  return NextResponse.json({
    reminder: reminderConfig(),
    authConfigured: Boolean(
      process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    ),
  })
}
