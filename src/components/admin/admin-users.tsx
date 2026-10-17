"use client"

/**
 * Admins & Access — the real admin_roles roster (super admin view).
 *
 * Without SUPABASE_SERVICE_ROLE_KEY the server cannot read OTHER users'
 * roles (by design — RLS grants only self-read), and this page honestly
 * shows the setup steps instead of pretending. Everyone else sees their own
 * verified identity from /api/admin/whoami.
 */

import { useCallback, useEffect, useState } from "react"
import { useAdminSession } from "@/lib/auth/use-admin-session"

interface AdminsResponse {
  available: boolean
  reason?: string
  admins?: Array<{
    userId: string
    email: string | null
    role: "admin" | "super_admin" | "unknown"
    grantedAt: string
    grantedBy: string | null
  }>
}

export function AdminUsers() {
  const session = useAdminSession()
  const [data, setData] = useState<AdminsResponse | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/users", { headers: session.authHeaders(), cache: "no-store" })
      if (res.status === 403) {
        setError("Only a Super Admin can view the full admin roster.")
        return
      }
      if (res.status === 503) {
        setData((await res.json()) as AdminsResponse)
        return
      }
      if (!res.ok) throw new Error(`status ${res.status}`)
      setData((await res.json()) as AdminsResponse)
    } catch {
      setError("Could not load the admin roster.")
    }
  }, [session])

  useEffect(() => {
    if (session.phase === "signed-in" && !session.denied) void load()
  }, [session.phase, session.denied, load])

  return (
    <>
      <div className="d-flex align-items-center gap-3 mb-4">
        <span className="brand-mark" style={{ width: 44, height: 44, borderRadius: 14 }}>
          <i className="bi bi-people fs-5" />
        </span>
        <div>
          <h1 className="page-title mb-0">Admins &amp; Access</h1>
          <p className="page-subtitle mb-0">Who can open this dashboard — enforced server-side on every API call.</p>
        </div>
      </div>

      <div className="row g-3">
        <div className="col-12 col-xl-7">
          <div className="card h-100">
            <div className="card-body">
              <h2 className="section-heading mb-1">Admin roster</h2>
              <p className="small-muted mb-3">Rows of the <code className="font-monospace">admin_roles</code> table (Supabase).</p>

              {error ? <div className="alert alert-warning small">{error}</div> : null}

              {data && !data.available ? (
                <div className="token-note p-3 small mb-3">
                  <i className="bi bi-info-circle me-2" />
                  {data.reason}
                </div>
              ) : null}

              {data?.available && data.admins ? (
                <div className="table-responsive">
                  <table className="table table-hover mb-0">
                    <thead>
                      <tr><th>Account</th><th>Role</th><th>Granted</th></tr>
                    </thead>
                    <tbody>
                      {data.admins.map((a) => (
                        <tr key={a.userId}>
                          <td>
                            <div className="small fw-semibold">{a.email ?? "email not resolvable"}</div>
                            <div className="footer-note font-monospace text-truncate" style={{ maxWidth: 240 }} title={a.userId}>{a.userId}</div>
                          </td>
                          <td>
                            <span className={`badge rounded-pill ${a.role === "super_admin" ? "text-bg-primary" : "text-bg-secondary"}`}>
                              {a.role === "super_admin" ? "Super Admin" : a.role === "admin" ? "Admin" : "Unknown"}
                            </span>
                          </td>
                          <td className="small-muted">{new Date(a.grantedAt).toLocaleDateString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : !error ? (
                <p className="small-muted mb-0">Loading roster…</p>
              ) : null}
            </div>
          </div>
        </div>

        <div className="col-12 col-xl-5">
          <div className="card h-100">
            <div className="card-body">
              <h2 className="section-heading mb-1">Your session</h2>
              <p className="small-muted mb-3">Verified by <code className="font-monospace">/api/admin/whoami</code> just now.</p>
              <dl className="mb-0">
                <dt className="small">Account</dt>
                <dd className="small text-body-secondary">{session.email ?? "—"}</dd>
                <dt className="small">Role</dt>
                <dd>
                  <span className={`badge rounded-pill ${session.role === "super_admin" ? "text-bg-primary" : "text-bg-secondary"}`}>
                    {session.role === "super_admin" ? "Super Admin" : session.role === "admin" ? "Admin" : "unknown"}
                  </span>
                </dd>
              </dl>
              <hr className="border-secondary-subtle" />
              <h3 className="small fw-bold mb-2">Grant or revoke admin access</h3>
              <ol className="small text-body-secondary ps-3 mb-0">
                <li className="mb-1">Create the account in Supabase Dashboard → Authentication → Users (Auto Confirm).</li>
                <li className="mb-1">Copy the user UUID, then run in the SQL Editor:<br />
                  <code className="font-monospace d-block mt-1 p-2 rounded" style={{ background: "rgba(255,255,255,.04)" }}>
                    insert into public.admin_roles (user_id, role, granted_by){"\n"}values ('&lt;UUID&gt;', 'admin', 'manual');
                  </code>
                </li>
                <li>Revocation = delete that row — it takes effect on the next API call (nothing is cached).</li>
              </ol>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}
