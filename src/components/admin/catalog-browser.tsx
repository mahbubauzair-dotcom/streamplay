"use client"

/**
 * Catalog browser — real, read-only view of the on-device registry that backs
 * the public /movies and /webseries pages (data/zeo/zeo.db via
 * queryMovies/querySeries). Search + sort + pagination against the
 * admin-gated /api/admin/catalog. No mutations (the registry is owned by the
 * catalog pipeline), no sample data — unavailable datasets surface honestly.
 */

import { useCallback, useEffect, useRef, useState } from "react"
import { useAdminSession } from "@/lib/auth/use-admin-session"

interface MovieItem {
  id: number
  name: string
  year: number | null
  quality: string | null
  lang: string | null
  cat: string | null
  ext: string | null
  logo: string | null
}

interface SeriesItem {
  id: number
  name: string
  year: number | null
  langs: string | null
  eps: number | null
  logo: string | null
}

type CatalogRow = MovieItem | SeriesItem

interface CatalogResponse {
  available: boolean
  kind: "movie" | "series"
  items: CatalogRow[]
  total: number
  page: number
  limit: number
  error?: string
}

const PAGE_SIZE = 48

function isSeries(row: CatalogRow): row is SeriesItem {
  return "eps" in row
}

export function CatalogBrowser({
  kind,
  title,
  subtitle,
  icon,
}: {
  kind: "movie" | "series"
  title: string
  subtitle: string
  icon: string
}) {
  const session = useAdminSession()
  const [q, setQ] = useState("")
  const [debouncedQ, setDebouncedQ] = useState("")
  const [sort, setSort] = useState("")
  const [page, setPage] = useState(1)
  const [data, setData] = useState<CatalogResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  // debounce the search box
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q.trim()), 350)
    return () => clearTimeout(t)
  }, [q])

  // any new search/sort resets pagination
  useEffect(() => {
    setPage(1)
  }, [debouncedQ, sort, kind])

  const load = useCallback(async () => {
    if (session.phase !== "signed-in" || session.denied) return
    abortRef.current?.abort()
    const ctrl = new AbortController()
    abortRef.current = ctrl
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams({ kind, page: String(page), limit: String(PAGE_SIZE) })
      if (debouncedQ) params.set("q", debouncedQ)
      if (sort) params.set("sort", sort)
      const res = await fetch(`/api/admin/catalog?${params.toString()}`, {
        headers: session.authHeaders(),
        signal: ctrl.signal,
      })
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string }
        throw new Error(body.error ?? `Catalog request failed (${res.status})`)
      }
      setData((await res.json()) as CatalogResponse)
    } catch (e) {
      if (ctrl.signal.aborted) return
      setError(e instanceof Error ? e.message : "Failed to load the catalog")
    } finally {
      if (!ctrl.signal.aborted) setLoading(false)
    }
  }, [session, kind, page, debouncedQ, sort])

  useEffect(() => {
    void load()
    return () => abortRef.current?.abort()
  }, [load])

  const signedIn = session.phase === "signed-in" && !session.denied
  const total = data?.total ?? 0
  const limit = data?.limit ?? PAGE_SIZE
  const pageCount = Math.max(1, Math.ceil(total / limit))
  const rangeStart = total === 0 ? 0 : (data?.page ?? 1) * limit - limit + 1
  const rangeEnd = Math.min(total, (data?.page ?? 1) * limit)
  const sortOptions =
    kind === "movie"
      ? [
          ["", "Newest first"],
          ["az", "Title A–Z"],
          ["za", "Title Z–A"],
          ["oldest", "Oldest first"],
        ]
      : [
          ["", "Title A–Z"],
          ["newest", "Newest first"],
          ["largest", "Most episodes"],
        ]

  return (
    <>
      {/* ---- header ---- */}
      <div className="d-flex flex-column flex-xl-row align-items-xl-center justify-content-between gap-3 mb-4">
        <div className="d-flex align-items-center gap-3">
          <span className="brand-mark" style={{ width: 44, height: 44, borderRadius: 14 }}>
            <i className={`bi ${icon} fs-5`} />
          </span>
          <div>
            <h1 className="page-title mb-0">{title}</h1>
            <p className="page-subtitle mb-0">{subtitle}</p>
          </div>
        </div>
        <div className="d-flex flex-wrap align-items-center gap-2">
          {data?.available ? (
            <span className="badge rounded-pill px-3 py-2 bg-success-subtle text-success border border-success-subtle">
              {total.toLocaleString()} {kind === "movie" ? "titles" : "series"}
            </span>
          ) : null}
          <button className="btn btn-sm btn-outline-secondary" onClick={() => void load()} disabled={loading || !signedIn}>
            <i className={`bi bi-arrow-clockwise me-1${loading ? " spin" : ""}`} /> Refresh
          </button>
        </div>
      </div>

      {/* ---- controls ---- */}
      <div className="card mb-4">
        <div className="card-body py-3">
          <div className="row g-2 align-items-center">
            <div className="col-12 col-md">
              <div className="input-group">
                <span className="input-group-text"><i className="bi bi-search" /></span>
                <input
                  type="search"
                  className="form-control"
                  placeholder={kind === "movie" ? "Search movies by name…" : "Search series by name…"}
                  aria-label={`Search ${kind === "movie" ? "movies" : "series"}`}
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  disabled={!signedIn}
                />
                {q ? (
                  <button className="input-group-text" aria-label="Clear search" onClick={() => setQ("")}>
                    <i className="bi bi-x-lg small" />
                  </button>
                ) : null}
              </div>
            </div>
            <div className="col-12 col-md-4 col-xl-3">
              <select
                className="form-select"
                aria-label="Sort order"
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                disabled={!signedIn}
              >
                {sortOptions.map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* ---- honest states ---- */}
      {error ? (
        <div className="alert alert-warning d-flex align-items-start gap-2" role="alert">
          <i className="bi bi-exclamation-triangle-fill mt-1" />
          <div>{error}</div>
        </div>
      ) : null}

      {!signedIn ? null : loading && !data ? (
        <div className="d-flex align-items-center gap-3 py-5 text-body-secondary">
          <span className="spinner-border spinner-border-sm" style={{ color: "var(--sp-primary)" }} role="status" aria-hidden />
          <span className="small">Loading the registry…</span>
        </div>
      ) : data && !data.available ? (
        <div className="token-note p-3 small">
          <i className="bi bi-info-circle me-2" />
          {data.error ?? "Catalog dataset unavailable in this environment."}
        </div>
      ) : data && data.items.length === 0 ? (
        <div className="card">
          <div className="card-body text-center py-5 text-body-secondary">
            <i className={`bi ${icon} fs-1 d-block mb-2`} />
            {debouncedQ ? <>No registry entries match “{debouncedQ}”.</> : <>The registry is empty.</>}
          </div>
        </div>
      ) : data ? (
        <>
          <div className="card">
            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0">
                <thead>
                  <tr>
                    <th scope="col" className="ps-3">Title</th>
                    <th scope="col">Year</th>
                    <th scope="col" className="d-none d-md-table-cell">{kind === "movie" ? "Quality" : "Episodes"}</th>
                    <th scope="col" className="d-none d-lg-table-cell">{kind === "movie" ? "Language" : "Languages"}</th>
                    <th scope="col" className="d-none d-lg-table-cell pe-3">{kind === "movie" ? "Category" : null}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((row) => (
                    <tr key={`${row.id}`}>
                      <td className="ps-3">
                        <div className="d-flex align-items-center gap-3">
                          <span className="cat-thumb flex-shrink-0">
                            <i className={`bi ${icon}`} />
                            {row.logo ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={row.logo}
                                alt=""
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                  e.currentTarget.style.display = "none"
                                }}
                              />
                            ) : null}
                          </span>
                          <span className="small fw-semibold text-truncate" style={{ maxWidth: 360 }} title={row.name}>
                            {row.name}
                          </span>
                        </div>
                      </td>
                      <td className="small-muted">{row.year ?? "—"}</td>
                      {kind === "movie" ? (
                        <>
                          <td className="d-none d-md-table-cell">
                            {isSeries(row) ? null : (
                              row.quality ? <span className="badge rounded-pill bg-primary-subtle text-primary">{row.quality}</span> : <span className="small-muted">—</span>
                            )}
                          </td>
                          <td className="d-none d-lg-table-cell small-muted">{isSeries(row) ? "—" : (row.lang ?? "—")}</td>
                          <td className="d-none d-lg-table-cell pe-3 small-muted">{isSeries(row) ? null : (row.cat ?? "—")}</td>
                        </>
                      ) : (
                        <>
                          <td className="d-none d-md-table-cell small">{isSeries(row) && row.eps != null ? `${row.eps.toLocaleString()} episodes` : "—"}</td>
                          <td className="d-none d-lg-table-cell small-muted pe-3">{isSeries(row) ? (row.langs ?? "—") : "—"}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* ---- pagination ---- */}
          <div className="d-flex flex-column flex-sm-row align-items-center justify-content-between gap-2 mt-3">
            <span className="footer-note">
              {loading ? "Loading…" : `Showing ${rangeStart.toLocaleString()}–${rangeEnd.toLocaleString()} of ${total.toLocaleString()}`}
            </span>
            <div className="btn-group" role="group" aria-label="Catalog pagination">
              <button
                className="btn btn-sm btn-outline-secondary"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={loading || (data?.page ?? 1) <= 1}
              >
                <i className="bi bi-chevron-left me-1" /> Previous
              </button>
              <button className="btn btn-sm btn-outline-secondary disabled" aria-live="polite">
                Page {data?.page ?? 1} of {pageCount}
              </button>
              <button
                className="btn btn-sm btn-outline-secondary"
                onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
                disabled={loading || (data?.page ?? 1) >= pageCount}
              >
                Next <i className="bi bi-chevron-right ms-1" />
              </button>
            </div>
          </div>
        </>
      ) : null}
    </>
  )
}
