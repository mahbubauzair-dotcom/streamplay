import { NextRequest, NextResponse } from "next/server"
import { createServerClient } from "@supabase/ssr"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

/**
 * Auth callback — completes Supabase Auth flows that land back on the site:
 * Google OAuth redirect, email confirmation links, and password-recovery
 * links. The `code` is exchanged for a session server-side and stored in
 * httpOnly cookies by @supabase/ssr; the browser is then redirected to the
 * in-app path the flow started from (`next`, restricted to same-site paths).
 */

function safeNext(next: string | null): string {
  if (next && next.startsWith("/") && !next.startsWith("//")) return next
  return "/"
}

export async function GET(req: NextRequest) {
  const url = new URL(req.url)
  const code = url.searchParams.get("code")
  const next = safeNext(url.searchParams.get("next"))
  const origin = process.env.NEXT_PUBLIC_SITE_URL || url.origin

  if (!code) {
    return NextResponse.redirect(`${origin}${next}?auth=missing_code`)
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!supabaseUrl || !supabaseAnon) {
    return NextResponse.redirect(`${origin}${next}?auth=not_configured`)
  }

  const res = NextResponse.redirect(new URL(next, origin))
  const supabase = createServerClient(supabaseUrl, supabaseAnon, {
    cookies: {
      getAll() {
        return req.cookies.getAll()
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          res.cookies.set(name, value, {
            httpOnly: false,
            sameSite: "lax",
            secure: process.env.NODE_ENV === "production",
            path: "/",
          })
        }
      },
    },
  })

  const { error } = await supabase.auth.exchangeCodeForSession(code)
  if (error) {
    return NextResponse.redirect(`${origin}${next}?auth=error`)
  }
  return res
}
