"use client"

/**
 * SEO Center → Settings tab (spec Part 8 — "your keys, your control").
 *
 * StreamPlay NEVER provides Google keys. This panel stores the OWNER'S OWN
 * credentials server-side (Supabase `seo_settings`, service-role writes
 * only, RLS-locked). The browser only ever sees MASKED values and the real
 * configuration status — the full credential never round-trips back.
 *
 * Editing is super_admin-only; plain admins see the real status read-only.
 * Resolution order everywhere: database (here) → environment variable.
 */

import { useCallback, useEffect, useState } from "react"
import { Eye, EyeOff, KeyRound, Lock, ExternalLink, ShieldCheck } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { Card, CardTitle, Note } from "@/components/seo/shared"
import { adminFetch, type AdminRole } from "@/lib/auth/admin-client"

export interface GoogleSettingsStatus {
  apiKey: { configured: boolean; source: "database" | "environment" | null; masked: string | null }
  clientId: { configured: boolean; source: "database" | "environment" | null; masked: string | null }
  clientSecret: { configured: boolean; source: "database" | "environment" | null; masked: string | null }
  storeAvailable: boolean
}

interface FieldProps {
  label: string
  placeholder: string
  hint: string
  status: GoogleSettingsStatus["apiKey"] | null
  value: string
  onChange: (v: string) => void
  secret: boolean
  disabled: boolean
  onClear: () => void
}

function CredentialField({ label, placeholder, hint, status, value, onChange, secret, disabled, onClear }: FieldProps) {
  const [show, setShow] = useState(false)
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <label className="text-[12px] font-medium text-white/80">{label}</label>
        {status?.configured ? (
          <span className="text-[10px] text-white/45">
            saved {status.masked} ·{" "}
            {status.source === "database" ? (
              <span className="text-emerald-400">stored in database</span>
            ) : (
              <span className="text-[#f7bd63]">from environment variable</span>
            )}
          </span>
        ) : (
          <span className="text-[10px] text-white/35">not configured</span>
        )}
      </div>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Input
            type={show ? "text" : "password"}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            disabled={disabled}
            autoComplete="off"
            spellCheck={false}
            className="h-9 border-white/15 bg-white/5 pr-9 font-mono text-[12px]"
          />
          {secret && (
            <button
              type="button"
              onClick={() => setShow((s) => !s)}
              aria-label={show ? "Hide value" : "Show value"}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-white/40 hover:text-white/80"
            >
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          )}
        </div>
        {status?.source === "database" && !disabled && (
          <Button
            variant="outline"
            onClick={onClear}
            disabled={disabled}
            className="h-9 flex-none rounded-full border-white/15 bg-white/5 px-3 text-[11px] hover:bg-white/10"
          >
            Clear
          </Button>
        )}
      </div>
      <p className="mt-1 text-[10px] leading-relaxed text-white/35">{hint}</p>
    </div>
  )
}

export function SettingsPanel({ role, onGoTab }: { role: AdminRole | null; onGoTab: (t: "overview" | "audit" | "metadata" | "gsc" | "settings") => void }) {
  const isSuper = role === "super_admin"
  const [status, setStatus] = useState<GoogleSettingsStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [apiKey, setApiKey] = useState("")
  const [clientId, setClientId] = useState("")
  const [clientSecret, setClientSecret] = useState("")

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await adminFetch("/api/admin/seo/google-settings")
      if (res.status === 401 || res.status === 403) {
        toast.error("Session no longer authorized — sign in again")
        return
      }
      if (!res.ok) {
        toast.error("Could not load Google settings status")
        return
      }
      setStatus((await res.json()) as GoogleSettingsStatus)
    } catch {
      toast.error("Network error loading Google settings")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const save = async () => {
    const body: Record<string, string> = {}
    if (apiKey.trim() !== "") body.googleApiKey = apiKey.trim()
    if (clientId.trim() !== "") body.googleClientId = clientId.trim()
    if (clientSecret.trim() !== "") body.googleSecret = clientSecret.trim()
    if (Object.keys(body).length === 0) {
      toast.info("Nothing to save — paste a key first, or use Clear to remove a stored one")
      return
    }
    setSaving(true)
    try {
      const res = await adminFetch("/api/admin/seo/google-settings", {
        method: "POST",
        body: JSON.stringify(body),
      })
      const data = (await res.json().catch(() => ({}))) as { error?: string }
      if (res.status === 401 || res.status === 403) {
        toast.error(data.error ?? "Only the super admin can change Google credentials")
        return
      }
      if (!res.ok) {
        toast.error(data.error ?? "Save failed")
        return
      }
      setApiKey("")
      setClientId("")
      setClientSecret("")
      toast.success("Google credentials saved (stored server-side, masked from now on)")
      await load()
    } catch {
      toast.error("Network error saving credentials")
    } finally {
      setSaving(false)
    }
  }

  const clear = async (field: "googleApiKey" | "googleClientId" | "googleSecret") => {
    setSaving(true)
    try {
      const res = await adminFetch("/api/admin/seo/google-settings", {
        method: "POST",
        body: JSON.stringify({ [field]: "" }),
      })
      const data = (await res.json().catch(() => ({}))) as { error?: string }
      if (!res.ok) {
        toast.error(data.error ?? "Clear failed")
        return
      }
      toast.success("Stored value cleared — environment fallback (if any) applies again")
      await load()
    } catch {
      toast.error("Network error clearing value")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      {!status?.storeAvailable && !loading && (
        <Note tone="warn" icon={<Lock className="h-4 w-4 flex-none" />}>
          Secure storage is unavailable — the <code className="font-mono text-[11px]">seo_settings</code> table is
          missing (Supabase env or schema not applied). Status below still reflects the environment honestly, but saving
          will fail until the SEO schema SQL has been run.
        </Note>
      )}

      {/* ---- hero card: SEO API & Search Console (reference: owner design) ---- */}
      <Card className="border-[#f0093a]/30">
        <CardTitle
          icon={<KeyRound className="h-4 w-4 text-[#ff567a]" />}
          label="SEO API & Search Console"
          source="masked status · values never leave the server"
        />
        <p className="mb-4 max-w-3xl text-[12px] leading-relaxed text-white/55">
          Connect your Google Search Console and API keys to unlock advanced SEO insights, indexing status, and search
          performance data. StreamPlay does not provide keys — you paste your own, they are stored server-side
          encrypted-at-rest by Supabase and shown back to you masked. Your keys, your control.
        </p>

        <div className="grid gap-4 md:grid-cols-3">
          <CredentialField
            label="Google API Key (optional)"
            placeholder={status?.apiKey.configured ? `saved ${status.apiKey.masked} — paste to replace` : "Paste your Google API key"}
            hint="Google Cloud Console → APIs & Services → Credentials → API key. Powers PageSpeed Insights runs. Used at your own quota."
            status={status?.apiKey ?? null}
            value={apiKey}
            onChange={setApiKey}
            secret
            disabled={!isSuper || saving}
            onClear={() => void clear("googleApiKey")}
          />
          <CredentialField
            label="Google OAuth Client ID"
            placeholder={status?.clientId.configured ? `saved ${status.clientId.masked} — paste to replace` : "Paste your OAuth client ID"}
            hint="Google Cloud Console → Credentials → OAuth 2.0 Client (Web application). Authorised redirect URI: <your-origin>/api/admin/seo/gsc/callback"
            status={status?.clientId ?? null}
            value={clientId}
            onChange={setClientId}
            secret={false}
            disabled={!isSuper || saving}
            onClear={() => void clear("googleClientId")}
          />
          <CredentialField
            label="Google Secret Key"
            placeholder={status?.clientSecret.configured ? `saved ${status.clientSecret.masked} — paste to replace` : "Paste your OAuth client secret"}
            hint="The client secret that belongs to the OAuth client ID above. Used only server-side for the token exchange."
            status={status?.clientSecret ?? null}
            value={clientSecret}
            onChange={setClientSecret}
            secret
            disabled={!isSuper || saving}
            onClear={() => void clear("googleSecret")}
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button
            onClick={save}
            disabled={!isSuper || saving || loading}
            className="rounded-full bg-[#f0093a] px-5 hover:bg-[#d30734] disabled:opacity-40"
          >
            {saving ? "Saving…" : "Save Settings"}
          </Button>
          <p className="flex items-center gap-1.5 text-[11px] text-white/45">
            <Lock className="h-3.5 w-3.5" />
            {isSuper
              ? "Your keys are stored securely server-side. You can add or update them anytime from here."
              : "Read-only: only the super admin can add or change Google credentials."}
          </p>
        </div>
      </Card>

      {/* ---- GSC connect pointer ---- */}
      <Card>
        <CardTitle icon={<ShieldCheck className="h-4 w-4 text-[#ff567a]" />} label="Google Search Console connection" />
        <p className="mb-3 text-[12px] leading-relaxed text-white/55">
          Once your OAuth client ID and secret are saved above, connect the site in the Search Console tab: consent,
          property detection, search analytics, URL inspection and sitemap status. The stored refresh token is separate
          from these credentials and can be revoked anytime.
        </p>
        <Button
          variant="outline"
          onClick={() => onGoTab("gsc")}
          className="rounded-full border-white/15 bg-white/5 hover:bg-white/10"
        >
          <ExternalLink className="mr-1 h-4 w-4" /> Open Search Console tab
        </Button>
      </Card>

      {/* ---- environment fallback honesty ---- */}
      <Card>
        <CardTitle icon={<Lock className="h-4 w-4 text-white/50" />} label="How credential resolution works" />
        <ul className="list-disc space-y-1 pl-5 text-[12px] leading-relaxed text-white/55">
          <li>
            Values saved here are stored in the site database and take <span className="text-white/80">priority</span>{" "}
            over environment variables — updates apply immediately, no redeploy needed.
          </li>
          <li>
            With nothing saved here, the environment variables{" "}
            <code className="font-mono text-[11px]">PAGESPEED_API_KEY</code> and{" "}
            <code className="font-mono text-[11px]">GOOGLE_OAUTH_CLIENT_ID</code> /{" "}
            <code className="font-mono text-[11px]">GOOGLE_OAUTH_CLIENT_SECRET</code> are used (env changes require a
            redeploy).
          </li>
          <li>
            Clearing a stored value falls back to the environment variable again. Nothing is ever deleted from Google —
            revoking access happens in the Google Cloud Console or via the GSC disconnect button.
          </li>
        </ul>
      </Card>

      <p className={cn("text-[10px] text-white/25", loading && "animate-pulse")}>
        Status source: GET /api/admin/seo/google-settings (server-verified admin session) · statuses are real — no
        placeholder or sample keys exist in this deployment.
      </p>
    </div>
  )
}
