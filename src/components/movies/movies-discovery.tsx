"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { MovieCard } from "@/components/movies/movie-card"
import { MoviesCountryPanel } from "@/components/movies/movies-country-panel"
import { CatalogSidebar, langLabel, type SidebarGroup } from "@/components/public/catalog-sidebar"
import type { MovieFacets, MovieListItem } from "@/lib/movies-list"

/** Year-band categories sort by their leading year (newest first); everything else is a genre. */
const YEAR_BAND = /^(\d{4})(-\d{4})?$/
const NEW_RELEASES = /new releases/i

function buildMovieSidebarGroups(facets: MovieFacets, initialTotal: number): SidebarGroup[] {
  const yearBands = facets.categories
    .filter((c) => YEAR_BAND.test(c.name) || NEW_RELEASES.test(c.name))
    .sort((a, b) => {
      const ya = parseInt(a.name.match(/\d{4}/)?.[0] ?? "0", 10)
      const yb = parseInt(b.name.match(/\d{4}/)?.[0] ?? "0", 10)
      return yb - ya
    })
  const genres = facets.categories
    .filter((c) => !YEAR_BAND.test(c.name) && !NEW_RELEASES.test(c.name))
    .sort((a, b) => b.count - a.count)

  const groups: SidebarGroup[] = []
  if (yearBands.length > 0) {
    groups.push({ label: "Years", entries: yearBands.map((c) => ({ key: `g:${c.name}`, label: c.name, count: c.count })) })
  }
  if (genres.length > 0) {
    groups.push({ label: "Genres", entries: genres.map((c) => ({ key: `g:${c.name}`, label: c.name, count: c.count })) })
  }
  if (facets.languages.length > 0) {
    groups.push({
      label: "Language",
      entries: facets.languages.slice(0, 16).map((l) => ({ key: `l:${l.code}`, label: langLabel(l.code), count: l.count })),
    })
  }
  void initialTotal
  return groups
}

/**
 * MoviesDiscovery — the interactive island behind /movies/.
 *
 * Data: the EXISTING catalogue via /api/catalog/movies (read-only zeo
 * dataset — the same deduplicated (title, year) pool the app grid uses).
 * No fake records: loading / empty / error states are always honest.
 *
 * URL: ?genre=&country=&language=&year=&q=&sort= is the shareable filter
 * state (pushState, no reload; back/forward handled via popstate). All
 * variants stay canonical to /movies/ — no duplicate indexable pages.
 * The country facet is currently empty in the dataset, so the country
 * panel (and its mobile drawer trigger) render only if real country
 * metadata ever exists.
 */

const ALL = ""
const PAGE_SIZE = 12

interface MoviesState {
  genre: string
  country: string
  language: string
  year: string
  q: string
  sort: string // "title" | "year"
}

const DEFAULT_STATE: MoviesState = { genre: "", country: "", language: "", year: "", q: "", sort: "title" }

function readStateFromUrl(): MoviesState {
  const sp = new URLSearchParams(window.location.search)
  const sort = sp.get("sort") ?? "title"
  return {
    genre: sp.get("genre") ?? "",
    country: sp.get("country") ?? "",
    language: sp.get("language") ?? "",
    year: sp.get("year") ?? "",
    q: sp.get("q") ?? "",
    sort: sort === "year" ? "year" : "title",
  }
}

function stateToParams(s: MoviesState): URLSearchParams {
  const sp = new URLSearchParams()
  if (s.genre) sp.set("genre", s.genre)
  if (s.country) sp.set("country", s.country)
  if (s.language) sp.set("language", s.language)
  if (s.year) sp.set("year", s.year)
  if (s.q) sp.set("q", s.q)
  if (s.sort !== "title") sp.set("sort", s.sort)
  return sp
}

export function MoviesDiscovery({
  facets,
  initialItems,
  initialTotal,
}: {
  facets: MovieFacets
  initialItems: MovieListItem[]
  initialTotal: number
}) {
  const [state, setState] = useState<MoviesState>(DEFAULT_STATE)
  const [page, setPage] = useState(1)
  const [items, setItems] = useState<MovieListItem[]>(initialItems)
  const [total, setTotal] = useState(initialTotal)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)
  const [reloadNonce, setReloadNonce] = useState(0)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [urlReady, setUrlReady] = useState(false)
  const [searchInput, setSearchInput] = useState(DEFAULT_STATE.q)
  const popFrames = useRef<number[]>([])
  // latest-state mirror for deferred (debounced) commits — synced post-commit
  const stateRef = useRef<MoviesState>(DEFAULT_STATE)
  useEffect(() => {
    stateRef.current = state
  }, [state])

  // adopt shareable URL state after mount (avoids SSR mismatch). Deferred one
  // frame: post-mount URL adoption without a cascading synchronous re-render.
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const s = readStateFromUrl()
      setState(s)
      setSearchInput(s.q)
      setPage(1)
      setUrlReady(true)
    })
    return () => cancelAnimationFrame(id)
  }, [])

  const fetchList = useCallback(
    (s: MoviesState, p: number, ac: AbortController) => {
      const sp = stateToParams(s)
      sp.set("page", String(p))
      sp.set("limit", String(PAGE_SIZE))
      setLoading(true)
      setError(false)
      fetch(`/api/catalog/movies?${sp.toString()}`, { signal: ac.signal })
        .then((r) => {
          if (!r.ok) throw new Error(`movies request failed: ${r.status}`)
          return r.json() as Promise<{ items: MovieListItem[]; total: number }>
        })
        .then((d) => {
          setItems(d.items)
          setTotal(d.total)
          setLoading(false)
        })
        .catch((err) => {
          if (err.name === "AbortError") return
          setError(true)
          setLoading(false)
        })
    },
    []
  )

  const applyState = useCallback((next: MoviesState) => {
    setState(next)
    setPage(1)
    const url = new URL(window.location.href)
    const sp = stateToParams(next)
    url.search = sp.toString()
    window.history.pushState({}, "", url)
  }, [])

  // debounced commit of the toolbar search text into state.q (URL-persisted,
  // matching the design's shareable-state contract)
  useEffect(() => {
    const t = setTimeout(() => {
      const prev = stateRef.current
      if (prev.q !== searchInput) applyState({ ...prev, q: searchInput })
    }, searchInput ? 300 : 0)
    return () => clearTimeout(t)
  }, [searchInput, applyState])

  // re-fetch whenever filters, sort or page change (after URL adoption)
  const firstRun = useRef(true)
  useEffect(() => {
    if (!urlReady) return
    if (firstRun.current) {
      firstRun.current = false
      // SSR already delivered page 1 for the default state; if the URL carried
      // filters, fetch the matching page now
      if (JSON.stringify(state) === JSON.stringify(DEFAULT_STATE)) return
    }
    const ac = new AbortController()
    // kick off on the next tick so the effect body itself stays free of
    // synchronous state updates (loading flag flips inside fetchList)
    const t = setTimeout(() => fetchList(state, page, ac), 0)
    return () => {
      clearTimeout(t)
      ac.abort()
    }
  }, [state, page, urlReady, reloadNonce, fetchList])

  // browser back/forward → adopt URL state (no push). Same one-frame deferral
  // as the mount adoption; the fetch effect reacts to the state change.
  useEffect(() => {
    const onPop = () => {
      const id = requestAnimationFrame(() => {
        const s = readStateFromUrl()
        setState(s)
        setSearchInput(s.q)
        setPage(1)
      })
      popFrames.current.push(id)
    }
    window.addEventListener("popstate", onPop)
    return () => {
      window.removeEventListener("popstate", onPop)
      popFrames.current.forEach((id) => cancelAnimationFrame(id))
      popFrames.current = []
    }
  }, [])

  const change = (key: keyof MoviesState, value: string) => {
    if (state[key] === value) return
    applyState({ ...state, [key]: value })
  }

  const clearAll = () => {
    setSearchInput("")
    applyState(DEFAULT_STATE)
  }

  const goToPage = (p: number) => {
    setPage(p)
    document.getElementById("catalogue")?.scrollIntoView({ behavior: "smooth" })
  }

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const hasFilters =
    state.genre !== "" || state.country !== "" || state.language !== "" || state.year !== "" || state.q !== "" || state.sort !== "title"
  const hasCountryData = facets.countries.length > 0

  const selectClasses =
    "rounded-[10px] border border-[#233041] bg-[#101A28] px-3.5 py-2.5 text-[13px] text-[#E7EDF5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFBD75]"
  const chipClasses =
    "whitespace-nowrap rounded-full border border-[#233041] bg-[#0C1520] px-3 py-1.5 text-[12px] text-[#B8C4D4] transition-colors hover:border-[#3C4D64] aria-pressed:border-[#E5093A] aria-pressed:bg-[#E5093A] aria-pressed:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFBD75]"

  // Xtream-style left rail — years / genres / language groups with live counts.
  const sidebarGroups = buildMovieSidebarGroups(facets, initialTotal)
  const sidebarActiveKey = state.genre !== "" ? `g:${state.genre}` : state.language !== "" ? `l:${state.language}` : ""
  const sidebarSelect = (key: string) => {
    if (key === "") {
      clearAll()
      return
    }
    const sep = key.indexOf(":")
    const kind = key.slice(0, sep)
    const value = key.slice(sep + 1)
    if (kind === "g") change("genre", value)
    else if (kind === "l") change("language", value)
  }

  return (
    <>
      <div className="grid items-start gap-6 lg:grid-cols-[276px_minmax(0,1fr)]">
        {/* Xtream-style category rail (desktop) — chips remain below lg */}
        <div className="hidden lg:block">
          <CatalogSidebar
            title="Genres"
            totalCount={initialTotal}
            totalLabel="movies"
            allLabel="All Movies"
            groups={sidebarGroups}
            activeKey={sidebarActiveKey}
            onSelect={sidebarSelect}
            onReset={clearAll}
            hasSelection={hasFilters}
            searchPlaceholder="Search genres..."
          />
        </div>
        <div className="min-w-0">
          {/* category chips (mobile/tablet — the desktop rail replaces them) */}
          <nav id="categories" aria-label="Movie categories" className="scroll-mt-24 pb-1 pt-5 lg:hidden">
            <div className="flex max-h-[130px] flex-wrap gap-2 overflow-auto">
              <button
                type="button"
                aria-pressed={state.genre === ""}
                onClick={() => change("genre", "")}
                className={chipClasses}
              >
                All categories
              </button>
              {facets.categories.map((c) => (
                <button
                  key={c.name}
                  type="button"
                  aria-pressed={state.genre === c.name}
                  onClick={() => change("genre", c.name)}
                  className={chipClasses}
                >
                  {c.name} <span className="opacity-60">{c.count.toLocaleString("en-US")}</span>
                </button>
              ))}
            </div>
          </nav>

          {/* catalogue heading + count */}
          <div id="catalogue" className="mb-4 mt-6 flex flex-wrap items-center justify-between gap-3.5 scroll-mt-24">
            <h2 className="m-0 text-[20px] font-bold tracking-[-0.5px] text-[#F7F7F8]">Explore movies</h2>
            <small aria-live="polite" className="text-[12px] text-[#94A2B5]">
              {loading ? "Loading…" : `${total.toLocaleString("en-US")} movies`}
            </small>
          </div>

          {/* toolbar */}
          <div className="mb-5 flex flex-wrap gap-2">
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              aria-label="Search movies"
              placeholder="Search movie titles…"
              className="min-w-[150px] flex-1 rounded-[10px] border border-[#233041] bg-[#101A28] px-3.5 py-2.5 text-[13px] text-[#F7F7F8] placeholder:text-[#6F8095] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFBD75]"
            />
            <select
              value={state.language}
              onChange={(e) => change("language", e.target.value)}
              aria-label="Language"
              className={`max-w-[175px] lg:hidden ${selectClasses}`}
            >
              <option value="">All languages</option>
              {facets.languages.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.code} ({l.count.toLocaleString("en-US")})
                </option>
              ))}
            </select>
            <select
              value={state.year}
              onChange={(e) => change("year", e.target.value)}
              aria-label="Release year"
              className={`max-w-[175px] lg:hidden ${selectClasses}`}
            >
              <option value="">All years</option>
              {facets.years.map((y) => (
                <option key={y.year} value={y.year}>
                  {y.year} ({y.count.toLocaleString("en-US")})
                </option>
              ))}
            </select>
            <select
              value={state.sort}
              onChange={(e) => change("sort", e.target.value)}
              aria-label="Sort movies"
              className={`max-w-[175px] ${selectClasses}`}
            >
              <option value="title">Title A–Z</option>
              <option value="year">Newest release</option>
            </select>
            {hasCountryData && (
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className={`lg:hidden ${selectClasses}`}
              >
                Countries
              </button>
            )}
            <button
              type="button"
              onClick={clearAll}
              className="rounded-[10px] border border-[#233041] bg-transparent px-3.5 py-2.5 text-[13px] text-[#94A2B5] transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFBD75]"
            >
              Clear all
            </button>
          </div>

          {/* states */}
          {error ? (
            <div
              role="alert"
              className="rounded-[12px] border border-[#233041] bg-[#0C1420] p-[18px] text-[#94A2B5]"
            >
              <strong className="mb-1.5 block text-white">Something went wrong loading the catalogue.</strong>
              The catalogue could not be reached. Please try again.
              <div className="mt-3">
                <button
                  type="button"
                  onClick={() => setReloadNonce((n) => n + 1)}
                  className={selectClasses}
                >
                  Retry
                </button>
              </div>
            </div>
          ) : !loading && items.length === 0 ? (
            <div
              role="status"
              className="rounded-[12px] border border-[#233041] bg-[#0C1420] p-[18px] text-[#94A2B5]"
            >
              <strong className="mb-1.5 block text-white">No movies match this selection.</strong>
              Try another filter or clear your selections.
              <div className="mt-3">
                <button type="button" onClick={clearAll} className={selectClasses}>
                  Clear all
                </button>
              </div>
            </div>
          ) : (
            <div aria-busy={loading} className={loading ? "opacity-60 transition-opacity" : "transition-opacity"}>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4 min-[1550px]:grid-cols-5 md:gap-[18px]">
                {items.map((m) => (
                  <MovieCard key={`${m.id}-${m.title}`} movie={m} />
                ))}
              </div>

              {/* pagination */}
              {pages > 1 && (
                <nav aria-label="Catalogue pages" className="my-6 flex items-center justify-center gap-4">
                  <button
                    type="button"
                    disabled={page <= 1 || loading}
                    onClick={() => goToPage(page - 1)}
                    className={selectClasses}
                  >
                    ‹ Prev
                  </button>
                  <span aria-live="polite" aria-atomic="true" className="text-[13px] text-[#B9C6D7]">
                    Page {page} / {pages}
                  </span>
                  <button
                    type="button"
                    disabled={page >= pages || loading}
                    onClick={() => goToPage(page + 1)}
                    className={selectClasses}
                  >
                    Next ›
                  </button>
                </nav>
              )}
            </div>
          )}
        </div>

        {/* desktop country sidebar — only when real country metadata exists */}
        {hasCountryData && (
          <div className="hidden lg:block">
            <MoviesCountryPanel
              countries={facets.countries}
              total={initialTotal}
              activeCountry={state.country}
              onSelect={(c) => change("country", c)}
              onClear={clearAll}
              hasFilters={hasFilters}
            />
          </div>
        )}
      </div>

      {/* mobile country drawer — only when real country metadata exists */}
      {hasCountryData && (
        <div className="lg:hidden">
          <MoviesCountryPanel
            countries={facets.countries}
            total={initialTotal}
            activeCountry={state.country}
            onSelect={(c) => change("country", c)}
            onClear={clearAll}
            hasFilters={hasFilters}
            mobileOpen={drawerOpen}
            onCloseMobile={() => setDrawerOpen(false)}
          />
        </div>
      )}
    </>
  )
}
