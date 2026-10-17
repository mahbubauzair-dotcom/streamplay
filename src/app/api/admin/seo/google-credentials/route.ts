import { NextRequest, NextResponse } from "next/server"
import { requireSuperAdmin } from "@/lib/admin-auth"
import { getSetting, setSetting, deleteSetting } from "@/lib/seo/store"
import { serviceAccount } from "@/lib/seo/gsc"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * Google API credentials — super-admin management with server-side-only
 * secrets.
 *
 *   GET     masked status of every credential (values NEVER leave the server)
 *   POST    save credentials entered in the admin dashboard (validated;
 *           empty string clears that stored credential)
 *   DELETE  remove stored credentials (env vars are unaffected)
 *
 * STORAGE RULE: credentials are written ONLY when SUPABASE_SERVICE_ROLE_KEY
 * is configured — the anon-key REST path would rely on a wide-open RLS
 * policy, which is unacceptable for secrets. Without the service key this
 * API returns 503 with honest setup instructions (use Vercel env vars).
 *
 * Keys (seo_settings):
 *   google_oauth_client_id      — OAuth web client ID
 *   google_oauth_client_secret  — OAuth client secret (never displayed)
 *   google_pagespeed_api_key    — optional PageSpeed Insights key
 *
 * Precedence everywhere: env vars win; stored values are fallbacks. This
 * keeps Vercel-configured deployments identical to today and lets the owner
 * rotate credentials from the dashboard without a redeploy.
 */

type CredKey = "google_oauth_client_id" | "google_oauth_client_secret" | "google_pagespeed_api_key"

const CREDS: { key: CredKey; label: string; env: string | undefined; envName: string; maskStrategy: "tail" | "full" }[] = [
  {
    key: "google_oauth_client_id",
    label: "OAuth Client ID",
    env: process.env.GOOGLE_OAUTH_CLIENT_ID,
    envName: "GOOGLE_OAUTH_CLIENT_ID",
    maskStrategy: "tail",
  },
  {
    key: "google_oauth_client_secret",
    label: "OAuth Client Secret",
    env: process.env.GOOGLE_OAUTH_CLIENT_SECRET,
    envName: "GOOGLE_OAUTH_CLIENT_SECRET",
    maskStrategy: "full",
  },
  {
    key: "google_pagespeed_api_key",
    label: "PageSpeed API Key (optional)",
    env: process.env.PAGESPEED_API_KEY ?? process.env.PageSpeed_Insights_API,
    envName: "PAGESPEED_API_KEY",
    maskStrategy: "tail",
  },
]

function mask(value: string, strategy: "tail" | "full"): string {
  if (strategy === "full") return "••••••••"
  if (value.length <= 10) return "••••••"
  return `${value.slice(0, 6)}…${value.slice(-8)}`
}

function serviceKeyAvailable(): boolean {
  return Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY)
}

export async function GET(req: NextRequest) {
  const gate = await requireSuperAdmin(req)
  if (!gate.ok) return gate.response

  const credentials: Array<{ key: string; label: string; envName: string; status: string; source: string; masked: string | null; valueFromEnv: boolean }> = []
  for (const c of CREDS) {
    let stored: string | null | undefined = null
    try {
      stored = await getSetting(c.key)
    } catch {
      stored = undefined // store unavailable
    }
    const source = c.env ? "env" : stored ? "database" : "not set"
    const live = c.env ?? stored ?? ""
    credentials.push({
      key: c.key,
      label: c.label,
      envName: c.envName,
      status: source === "not set" ? "empty" : "configured",
      source,
      masked: live ? mask(live, c.maskStrategy) : null,
      valueFromEnv: Boolean(c.env),
    })
  }

  return NextResponse.json(
    {
      credentials,
      storage: {
        serviceKey: serviceKeyAvailable(),
        note: serviceKeyAvailable()
          ? "Credentials entered here are stored server-side (Supabase, service-role protected) and are never returned to the browser."
          : "Storing credentials from this page requires SUPABASE_SERVICE_ROLE_KEY (service-role access). Until then, set GOOGLE_OAUTH_CLIENT_ID / GOOGLE_OAUTH_CLIENT_SECRET / PAGESPEED_API_KEY in Vercel.",
      },
      searchConsole: {
        serviceAccountConfigured: Boolean(serviceAccount()),
        serviceAccountEmail: serviceAccount()?.client_email ?? null,
        hint: serviceAccount()
          ? "Service-account mode is active — OAuth entry is unnecessary for Search Console."
          : "Connect Search Console in the SEO Center after credentials are configured.",
      },
    },
    { headers: { "cache-control": "no-store" } }
  )
}

function validClientId(v: string): boolean {
  return /^[0-9A-Za-z\-_]+\.apps\.googleusercontent\.com$/.test(v)
}

export async function POST(req: NextRequest) {
  const gate = await requireSuperAdmin(req)
  if (!gate.ok) return gate.response

  if (!serviceKeyAvailable()) {
    return NextResponse.json(
      {
        error:
          "Credential storage requires SUPABASE_SERVICE_ROLE_KEY (the anon-key path is not safe for secrets). Set it in Vercel — or keep using Vercel env vars, which this page then reports as read-only status.",
        configured: false,
      },
      { status: 503 }
    )
  }

  let body: { clientId?: string; clientSecret?: string; apiKey?: string }
  try {
    body = (await req.json()) as typeof body
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 })
  }

  const clientId = body.clientId?.trim() ?? ""
  const clientSecret = body.clientSecret?.trim() ?? ""
  const apiKey = body.apiKey?.trim() ?? ""

  if (clientId && !validClientId(clientId)) {
    return NextResponse.json(
      { error: "Client ID must look like 1234567890-abc123.apps.googleusercontent.com" },
      { status: 400 }
    )
  }
  if (clientId && !clientSecret) {
    return NextResponse.json(
      { error: "Client Secret is required together with the Client ID (both or neither)." },
      { status: 400 }
    )
  }
  if (clientSecret && !clientId) {
    return NextResponse.json(
      { error: "Client ID is required together with the Client Secret (both or neither)." },
      { status: 400 }
    )
  }

  const results: string[] = []
  // '' (empty string) means "clear this credential"; undefined means untouched
  if (body.clientId !== undefined) {
    if (clientId === "") {
      await deleteSetting("google_oauth_client_id")
      results.push("OAuth Client ID cleared")
    } else {
      await setSetting("google_oauth_client_id", clientId)
      results.push("OAuth Client ID saved")
    }
  }
  if (body.clientSecret !== undefined) {
    if (clientSecret === "") {
      await deleteSetting("google_oauth_client_secret")
      results.push("OAuth Client Secret cleared")
    } else {
      await setSetting("google_oauth_client_secret", clientSecret)
      results.push("OAuth Client Secret saved")
    }
  }
  if (body.apiKey !== undefined) {
    if (apiKey === "") {
      await deleteSetting("google_pagespeed_api_key")
      results.push("PageSpeed API key cleared")
    } else {
      await setSetting("google_pagespeed_api_key", apiKey)
      results.push("PageSpeed API key saved")
    }
  }

  if (results.length === 0) {
    return NextResponse.json({ error: "Nothing to save — send at least one field." }, { status: 400 })
  }

  return NextResponse.json({ saved: results })
}

export async function DELETE(req: NextRequest) {
  const gate = await requireSuperAdmin(req)
  if (!gate.ok) return gate.response

  if (!serviceKeyAvailable()) {
    return NextResponse.json(
      { error: "Credential removal requires SUPABASE_SERVICE_ROLE_KEY.", configured: false },
      { status: 503 }
    )
  }

  for (const c of CREDS) {
    await deleteSetting(c.key).catch(() => null)
  }
  return NextResponse.json({ cleared: "stored credentials removed (env vars untouched)" })
}
