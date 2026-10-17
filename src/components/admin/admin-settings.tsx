"use client"

/**
 * Admin Settings — Google API credentials (SUPER ADMIN ONLY).
 *
 * Security model:
 *   - All three fields render EMPTY by default. A stored/env credential is
 *     shown ONLY as a masked hint (first 6 + last 8 chars for IDs/keys,
 *     dots for the secret) — raw values never reach the browser.
 *   - Saves go to /api/admin/seo/google-credentials (super_admin gate,
 *     service-role storage server-side). Without the service key the page
 *     says so honestly and points at Vercel env vars.
 *   - Search Console connection lives in the SEO Center (GSC panel).
 */

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useAdminSession } from "@/lib/auth/use-admin-session"

interface CredStatus {
  key: string
  label: string
  envName: string
  status: "empty" | "configured"
  source: "env" | "database" | "not set"
  masked: string | null
  valueFromEnv: boolean
}

interface Status {
  credentials: CredStatus[]
  storage: { serviceKey: boolean; note: string }
  searchConsole: { serviceAccountConfigured: boolean; serviceAccountEmail: string | null; hint: string }
}

export function AdminSettings() {
  const session = useAdminSession()
  const [status, setStatus] = useState<Status | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  const [clientId, setClientId] = useState("")
  const [clientSecret, setClientSecret] = useState("")
  const [apiKey, setApiKey] = useState("")
  const [showSecret, setShowSecret] = useState(false)

  const load = useCallback(async () => {
    setBusy(true)
    try {
      const res = await fetch("/api/admin/seo/google-credentials", {
        headers: session.authHeaders(),
        cache: "no-store",
      })
      if (res.status === 403) {
        setError("Only a Super Admin can manage Google API credentials.")
        return
      }
      if (!res.ok) throw new Error(`status ${res.status}`)
      setStatus((await res.json()) as Status)
      setError(null)
    } catch {
      setError("Could not load the credential status.")
    } finally {
      setBusy(false)
    }
  }, [session])

  useEffect(() => {
    if (session.phase === "signed-in" && !session.denied) void load()
  }, [session.phase, session.denied, load])

  const save = async () => {
    setBusy(true)
    setNotice(null)
    try {
      const body: Record<string, string> = {}
      if (clientId.trim()) body.clientId = clientId.trim()
      if (clientSecret.trim()) body.clientSecret = clientSecret.trim()
      if (apiKey.trim()) body.apiKey = apiKey.trim()
      if (Object.keys(body).length === 0) {
        setNotice("Enter at least one value before saving — fields stay empty for security.")
        return
      }
      const res = await fetch("/api/admin/seo/google-credentials", {
        method: "POST",
        headers: { ...session.authHeaders(), "content-type": "application/json" },
        body: JSON.stringify(body),
      })
      const data = (await res.json()) as { saved?: string[]; error?: string }
      if (!res.ok) {
        setError(data.error ?? `Save failed (${res.status})`)
        return
      }
      setNotice(data.saved?.join(" · ") ?? "Saved")
      setClientId("")
      setClientSecret("")
      setApiKey("")
      await load()
    } catch {
      setError("Save failed — network error.")
    } finally {
      setBusy(false)
    }
  }

  const clearAll = async () => {
    setBusy(true)
    setNotice(null)
    try {
      const res = await fetch("/api/admin/seo/google-credentials", {
        method: "DELETE",
        headers: session.authHeaders(),
      })
      const data = (await res.json()) as { cleared?: string; error?: string }
      if (!res.ok) {
        setError(data.error ?? `Clear failed (${res.status})`)
        return
      }
      setNotice(data.cleared ?? "Cleared")
      await load()
    } catch {
      setError("Clear failed — network error.")
    } finally {
      setBusy(false)
    }
  }

  const field = (c: CredStatus | undefined) => (
    <div className="d-flex align-items-center gap-2">
      {c?.status === "configured" ? (
        <>
          <span className="badge text-bg-success"><i className="bi bi-check-lg me-1" />Configured</span>
          <span className="footer-note font-monospace">{c.masked}</span>
          <span className="badge-outline badge">{c.source === "env" ? `env · ${c.envName}` : "server-side store"}</span>
          {c.valueFromEnv ? <span className="footer-note">(env value wins; saved value is a fallback)</span> : null}
        </>
      ) : (
        <>
          <span className="badge text-bg-secondary">Empty</span>
          <span className="footer-note">no value stored — expected default</span>
        </>
      )}
    </div>
  )

  const oauthCred = status?.credentials.find((c) => c.key === "google_oauth_client_id")
  const secretCred = status?.credentials.find((c) => c.key === "google_oauth_client_secret")
  const keyCred = status?.credentials.find((c) => c.key === "google_pagespeed_api_key")

  return (
    <>
      <div className="d-flex align-items-center gap-3 mb-2">
        <span className="brand-mark" style={{ width: 44, height: 44, borderRadius: 14 }}>
          <i className="bi bi-sliders fs-5" />
        </span>
        <div>
          <h1 className="page-title mb-0">Settings</h1>
          <p className="page-subtitle mb-0">Google API credentials and integration status. Super admin only.</p>
        </div>
      </div>

      {session.role !== "super_admin" ? (
        <div className="alert alert-warning d-flex align-items-start gap-2 mt-3" role="alert">
          <i className="bi bi-shield-lock mt-1" />
          <div>
            This section is restricted to <strong>Super Admin</strong> accounts. Your role:{" "}
            <strong>{session.role ?? "unknown"}</strong>. Ask a super admin to upgrade your role in Supabase.
          </div>
        </div>
      ) : null}

      {error ? (
        <div className="alert alert-warning d-flex align-items-start gap-2 mt-3" role="alert">
          <i className="bi bi-exclamation-triangle mt-1" />
          <div>{error}</div>
        </div>
      ) : null}
      {notice ? (
        <div className="alert alert-success d-flex align-items-start gap-2 mt-3" role="alert">
          <i className="bi bi-check-circle mt-1" />
          <div>{notice}</div>
        </div>
      ) : null}

      <div className="row g-3 mt-1">
        <div className="col-12 col-xl-8">
          <div className="card h-100">
            <div className="card-body">
              <div className="d-flex align-items-center justify-content-between mb-1">
                <h2 className="section-heading mb-0"><i className="bi bi-google text-primary me-2" />Google API Credentials</h2>
                <span className="badge-outline badge">secrets never leave the server</span>
              </div>
              <p className="small-muted mb-4">
                All fields are empty by default. Values are processed and stored server-side only; the
                browser receives masked status, never the credentials.
              </p>

              {status && !status.storage.serviceKey ? (
                <div className="token-note p-3 mb-4 small">
                  <i className="bi bi-info-circle me-2" />
                  {status.storage.note}
                </div>
              ) : null}

              <div className="mb-4">
                <label className="form-label small fw-semibold" htmlFor="cred-client-id">OAuth Client ID</label>
                <div className="mb-1">{field(oauthCred)}</div>
                <input
                  id="cred-client-id"
                  type="text"
                  className="form-control font-monospace"
                  placeholder="1234567890-abc123.apps.googleusercontent.com"
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>

              <div className="mb-4">
                <label className="form-label small fw-semibold" htmlFor="cred-client-secret">OAuth Client Secret</label>
                <div className="mb-1">{field(secretCred)}</div>
                <div className="input-group">
                  <input
                    id="cred-client-secret"
                    type={showSecret ? "text" : "password"}
                    className="form-control font-monospace"
                    placeholder="GOCSPX-…"
                    value={clientSecret}
                    onChange={(e) => setClientSecret(e.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <button className="input-group-text" type="button" aria-label={showSecret ? "Hide secret" : "Show secret"} onClick={() => setShowSecret((v) => !v)}>
                    <i className={`bi ${showSecret ? "bi-eye-slash" : "bi-eye"}`} />
                  </button>
                </div>
              </div>

              <div className="mb-4">
                <label className="form-label small fw-semibold" htmlFor="cred-api-key">PageSpeed API Key (optional)</label>
                <div className="mb-1">{field(keyCred)}</div>
                <input
                  id="cred-api-key"
                  type="password"
                  className="form-control font-monospace"
                  placeholder="AIza…"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                />
                <div className="form-text">Raises the PageSpeed Insights quota. Without it, PSI still works at low volume.</div>
              </div>

              <div className="d-flex flex-wrap gap-2">
                <button className="btn btn-primary" onClick={() => void save()} disabled={busy || session.role !== "super_admin"}>
                  <i className="bi bi-save me-1" />{busy ? "Saving…" : "Save credentials"}
                </button>
                <button className="btn btn-outline-secondary" onClick={() => void clearAll()} disabled={busy || session.role !== "super_admin"}>
                  <i className="bi bi-eraser me-1" />Clear stored values
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="col-12 col-xl-4">
          <div className="card h-100">
            <div className="card-body">
              <h2 className="section-heading mb-1"><i className="bi bi-search-heart text-primary me-2" />Search Console</h2>
              <p className="small-muted mb-3">Connection management lives in the SEO Center.</p>
              {status ? (
                <>
                  <div className="d-flex justify-content-between align-items-center mb-2">
                    <span className="small">Mode</span>
                    <span className="badge rounded-pill bg-info-subtle text-info">
                      {status.searchConsole.serviceAccountConfigured ? "Service account" : "OAuth (when connected)"}
                    </span>
                  </div>
                  {status.searchConsole.serviceAccountEmail ? (
                    <div className="small mb-2">
                      <span className="footer-note d-block">Service account</span>
                      <span className="font-monospace small">{status.searchConsole.serviceAccountEmail}</span>
                    </div>
                  ) : null}
                  <p className="token-note p-3 small mb-3">
                    <i className="bi bi-info-circle me-2" />{status.searchConsole.hint}
                  </p>
                </>
              ) : (
                <p className="small-muted">Loading status…</p>
              )}
              <Link href="/admin/seo" className="btn btn-sm btn-outline-primary">
                Open SEO Center <i className="bi bi-arrow-up-right ms-1" />
              </Link>
              <hr className="border-secondary-subtle" />
              <h3 className="small fw-bold mb-2">Storage</h3>
              <p className="small-muted mb-0">
                {status
                  ? status.storage.note
                  : "Credential status loads from the server once the page opens."}
              </p>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}
