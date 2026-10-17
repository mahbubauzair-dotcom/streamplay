"use client"

/**
 * Admin shell — Bootstrap 5.3 dashboard chrome + the Supabase session gate.
 *
 * Layout mirrors the owner's approved preview: persistent left sidebar
 * (offcanvas on < lg), sticky topbar with module search and the account
 * menu, dark navy surfaces with StreamPlay red accents. All interactivity
 * is React state — the Bootstrap JS bundle is not loaded.
 *
 * Gate states (honest, no pretending):
 *   restoring    — spinner while the Supabase session is restored
 *   not ready    — auth env missing on this deployment (setup steps shown)
 *   signed-out   — sign-in card (email + password)
 *   denied       — valid Supabase account WITHOUT an admin_roles row
 *   signed-in    — the shell; APIs still enforce admin_roles server-side
 */

import { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useAdminSession } from "@/lib/auth/use-admin-session"
import { AdminLoginCard } from "@/components/auth/admin-login"

interface NavItem {
  href: string
  label: string
  icon: string
  superAdminOnly?: boolean
}

const NAV: { group: string; items: NavItem[] }[] = [
  { group: "Dashboard", items: [{ href: "/admin", label: "Overview", icon: "bi-grid-1x2-fill" }] },
  {
    group: "Content",
    items: [
      { href: "/admin/movies", label: "Movies", icon: "bi-film" },
      { href: "/admin/webseries", label: "Web Series", icon: "bi-collection-play" },
      { href: "/admin/streams", label: "Live TV Channels", icon: "bi-tv" },
      { href: "/admin/iptv", label: "IPTV Lines", icon: "bi-hdd-network" },
    ],
  },
  {
    group: "Growth & SEO",
    items: [
      { href: "/admin/seo", label: "SEO Center", icon: "bi-search" },
      { href: "/admin/seo/settings", label: "SEO Settings", icon: "bi-sliders" },
    ],
  },
  {
    group: "System",
    items: [
      { href: "/admin/users", label: "Admins & Access", icon: "bi-people" },
      { href: "/admin/settings", label: "Settings", icon: "bi-gear", superAdminOnly: true },
    ],
  },
]

export function AdminRoot({ children }: { children: React.ReactNode }) {
  const session = useAdminSession()
  const pathname = usePathname()
  const [navOpen, setNavOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [query, setQuery] = useState("")
  const menuRef = useRef<HTMLDivElement>(null)

  // close the mobile nav + account menu on route change
  useEffect(() => {
    setNavOpen(false)
    setMenuOpen(false)
  }, [pathname])

  // click-outside for the account dropdown
  useEffect(() => {
    if (!menuOpen) return
    const onDoc = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false)
    }
    document.addEventListener("mousedown", onDoc)
    return () => document.removeEventListener("mousedown", onDoc)
  }, [menuOpen])

  const nav = useMemo(
    () =>
      NAV.map((g) => ({
        ...g,
        items: g.items.filter((i) => !i.superAdminOnly || session.role === "super_admin"),
      })).filter((g) => g.items.length > 0),
    [session.role]
  )

  const q = query.trim().toLowerCase()

  // ---------- gate: restoring ----------
  if (session.phase === "restoring") {
    return (
      <div className="d-flex align-items-center justify-content-center" style={{ minHeight: "70vh" }}>
        <div className="d-flex align-items-center gap-3 text-body-secondary">
          <span className="spinner-border spinner-border-sm" style={{ color: "var(--sp-primary)" }} role="status" aria-hidden />
          <span className="small">Restoring admin session…</span>
        </div>
      </div>
    )
  }

  // ---------- gate: auth not configured ----------
  if (!session.authReady) {
    return (
      <div className="admin-content d-flex align-items-center justify-content-center" style={{ minHeight: "80vh" }}>
        <div className="card" style={{ maxWidth: 480, width: "100%" }}>
          <div className="card-body p-4">
            <div className="d-flex align-items-center gap-2 mb-3">
              <span className="metric-icon bg-warning-subtle text-warning"><i className="bi bi-shield-exclamation" /></span>
              <h1 className="section-heading mb-0">Admin authentication not configured</h1>
            </div>
            <p className="small text-body-secondary mb-0">
              This deployment has no Supabase auth environment. Set{" "}
              <code className="font-monospace small">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
              <code className="font-monospace small">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> in Vercel and redeploy, then
              create your admin with <code className="font-monospace small">supabase/sql/setup_admin.sql</code>.
            </p>
          </div>
        </div>
      </div>
    )
  }

  // ---------- gate: signed out / denied ----------
  if (session.phase !== "signed-in" || session.denied) {
    return (
      <div className="admin-content">
        <AdminLoginCard
          phase={session.phase}
          email={session.email}
          denied={session.denied}
          authReady={session.authReady}
          signIn={session.signIn}
          signOut={session.signOut}
        />
      </div>
    )
  }

  // ---------- shell ----------
  const initial = (session.email ?? "A").trim().charAt(0).toUpperCase()
  return (
    <>
      {/* ---- sidebar ---- */}
      <aside
        className={`sidebar offcanvas-lg offcanvas-start${navOpen ? " show" : ""}`}
        tabIndex={-1}
        id="adminSidebar"
        aria-label="Admin navigation"
      >
        <div className="sidebar-brand d-flex align-items-center gap-2 px-3 border-bottom flex-shrink-0">
          <span className="brand-mark"><i className="bi bi-play-fill fs-5" /></span>
          <Link href="/admin" className="brand-word text-decoration-none text-white">Stream<span>Play</span></Link>
          <button
            className="btn-close btn-close-white ms-auto d-lg-none"
            aria-label="Close menu"
            onClick={() => setNavOpen(false)}
          />
        </div>
        <nav className="side-nav nav flex-column overflow-auto flex-grow-1" aria-label="Main administration">
          {nav.map((g) => (
            <div key={g.group}>
              <div className="nav-label">{g.group}</div>
              {g.items.map((item) => {
                const active = pathname === item.href
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`nav-link side${active ? " active" : ""}`}
                    aria-current={active ? "page" : undefined}
                  >
                    <i className={`bi ${item.icon}`} />
                    <span>{item.label}</span>
                  </Link>
                )
              })}
            </div>
          ))}
        </nav>
        <div className="p-3 mt-auto">
          <div className="sidebar-status p-3">
            <div className="d-flex align-items-center gap-2 fw-semibold small text-success">
              <span className="status-dot" /> Supabase session active
            </div>
            <div className="small-muted mt-1 text-truncate" title={session.email ?? undefined}>
              {session.email ?? "signed in"}
            </div>
            <div className="mt-1">
              <span className="badge rounded-pill bg-primary-subtle text-primary">
                {session.role === "super_admin" ? "Super Admin" : "Admin"}
              </span>
            </div>
          </div>
          <div className="d-flex align-items-center gap-2 mt-3 px-1">
            <span className="brand-mark" style={{ width: 28, height: 28, borderRadius: 9 }}>
              <i className="bi bi-play-fill" style={{ fontSize: ".8rem" }} />
            </span>
            <div className="small fw-bold">
              Stream<span className="text-primary">Play</span>
              <div className="footer-note">Admin control center</div>
            </div>
            <span className="ms-auto footer-note">v2.0</span>
          </div>
        </div>
      </aside>
      {navOpen ? (
        <div
          className="offcanvas-backdrop fade show d-lg-none"
          onClick={() => setNavOpen(false)}
          aria-hidden="true"
        />
      ) : null}

      {/* ---- main column ---- */}
      <div className="main">
        <header className="navbar topbar sticky-top border-bottom px-3 px-lg-4">
          <button
            className="btn btn-outline-secondary d-lg-none"
            aria-label="Open admin menu"
            aria-expanded={navOpen}
            onClick={() => setNavOpen((v) => !v)}
          >
            <i className="bi bi-list fs-5" />
          </button>
          <div className="input-group top-search ms-2 ms-lg-0">
            <span className="input-group-text"><i className="bi bi-search" /></span>
            <input
              type="search"
              className="form-control"
              placeholder="Search admin modules…"
              aria-label="Search admin modules"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {q ? (
              <button className="input-group-text" aria-label="Clear search" onClick={() => setQuery("")}>
                <i className="bi bi-x-lg small" />
              </button>
            ) : null}
          </div>
          <div className="ms-auto d-flex align-items-center gap-3">
            <Link href="/" className="btn btn-link p-0 text-body-secondary" aria-label="Back to site" title="Back to site">
              <i className="bi bi-box-arrow-up-right fs-6" />
            </Link>
            <div className="dropdown" ref={menuRef}>
              <button
                className="btn p-0 d-flex align-items-center gap-2 text-start"
                aria-expanded={menuOpen}
                aria-label="Admin account menu"
                onClick={() => setMenuOpen((v) => !v)}
              >
                <span className="chip rounded-circle bg-primary text-white fw-bold">{initial}</span>
                <span className="d-none d-sm-block lh-sm">
                  <span className="d-block small fw-semibold">{session.email?.split("@")[0] ?? "Admin"}</span>
                  <span className="d-block footer-note">{session.role === "super_admin" ? "Super Admin" : "Admin"}</span>
                </span>
                <i className="bi bi-chevron-down small-muted ms-1" />
              </button>
              <ul className={`dropdown-menu dropdown-menu-end shadow${menuOpen ? " show" : ""}`}>
                <li>
                  <span className="dropdown-item-text small-muted text-truncate" style={{ maxWidth: 260 }}>
                    {session.email}
                  </span>
                </li>
                <li><hr className="dropdown-divider" /></li>
                <li>
                  <button className="dropdown-item" onClick={() => void session.refreshIdentity()}>
                    <i className="bi bi-arrow-clockwise me-2" />Refresh access
                  </button>
                </li>
                <li>
                  <button className="dropdown-item text-danger" onClick={() => void session.signOut()}>
                    <i className="bi bi-box-arrow-right me-2" />Sign out
                  </button>
                </li>
              </ul>
            </div>
          </div>
        </header>

        <main className="admin-content admin-host">{children}</main>
      </div>
    </>
  )
}
