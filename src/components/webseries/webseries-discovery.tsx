"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { SeriesCard } from "@/components/webseries/series-card"
import { WebseriesSeasonsPanel } from "@/components/webseries/webseries-seasons-panel"
import { CatalogSidebar, langLabel, type SidebarGroup } from "@/components/public/catalog-sidebar"
import type { SeriesFacets, SeriesListItem } from "@/lib/series-list"

/**
 * WebseriesDiscovery — the interactive island behind /webseries/.
 *
 * Data: the EXISTING catalogue via /api/catalog/series (read-only zeo
 * dataset — the same eligible series pool the SEO registry publishes).
 * No fake records: loading / empty / error states are always honest.
 *
 * URL: ?language=&year=&seasons=&q=&sort= is the shareable filter state
 * (pushState, no reload; back/forward handled via popstate). All variants
 * stay canonical to /webseries/ — no duplicate indexable pages.
 *
 * Season collections are REAL: facets.seasons comes from the episodes
 * table, so chip/panel counts always match what filtering returns. There
 * is no country facet anywhere — the dataset carries no production-country
 * metadata and audio language is not a country.
 */

const ALL = ""
const PAGE_SIZE = 12

interface SeriesState {
  language: string
  year: string
  seasons: string
  q: string
  sort: string // "title" | "year"
}

const DEFAULT_STATE: SeriesState = { language: "", year: "", seasons: "", q: "", sort: "title" }

function readStateFromUrl(): SeriesState {
  const sp = new URLSearchParams(window.location.search)
  const sort = sp.get("sort") ?? "title"
  return {
    language: sp.get("language") ?? "",
    year: sp.get("year") ?? "",
    seasons: sp.get("seasons") ?? "",
    q: sp.get("q") ?? "",
    sort: sort === "year" ? "year" : "title",
  }
}

function stateToParams(s: SeriesState): URLSearchParams {
  const sp = new URLSearchParams()
  if (s.language) sp.set("language", s.language)
  if (s.year) sp.set("year", s.year)
  if (s.seasons) sp.set("seasons", s.seasons)
  if (s.q) sp.set("q", s.q)
  if (s.sort !== "title") sp.set("sort", s.sort)
  return sp
}

export function WebseriesDiscovery({
  facets,
  initialItems,
  initialTotal,
}: {
  facets: SeriesFacets
  initialItems: SeriesListItem[]
  initialTotal: number
}) {
  const [state, setState] = useState<SeriesState>(DEFAULT_STATE)
  const [page, setPage] = useState(1)
  const [items, setItems] = useState<SeriesListItem[]>(initialItems)
  const [total, setTotal] = useState(initialTotal)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)
  const [reloadNonce, setReloadNonce] = useState(0)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [urlReady, setUrlReady] = useState(false)
  const [searchInput, setSearchInput] = useState(DEFAULT_STATE.q)
  const popFrames = useRef<number[]>([])
  // latest-state mirror for deferred (debounced) commits — synced post-commit
  const stateRef = useRef<SeriesState>(DEFAULT_STATE)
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

  const fetchList = useCallback((s: SeriesState, p: number, ac: AbortController) => {
    const sp = stateToParams(s)
    sp.set("page", String(p))
    sp.set("limit", String(PAGE_SIZE))
    setLoading(true)
    setError(false)
    fetch(`/api/catalog/series?${sp.toString()}`, { signal: ac.signal })
      .then((r) => {
        if (!r.ok) throw new Error(`series request failed: ${r.status}`)
        return r.json() as Promise<{ items: SeriesListItem[]; total: number }>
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
  }, [])

  const applyState = useCallback((next: SeriesState) => {
    setState(next)
    setPage(1)
    const url = new URL(window.location.href)
    url.search = stateToParams(next).toString()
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

  const change = (key: keyof SeriesState, value: string) => {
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
    state.language !== "" || state.year !== "" || state.seasons !== "" || state.q !== "" || state.sort !== "title"
  const hasSeasonData = facets.seasons.length > 0

  const selectClasses =
    "rounded-[10px] border border-[#233041] bg-[#101A28] px-3.5 py-2.5 text-[13px] text-[#E7EDF5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFBD75]"
  const chipClasses =
    "whitespace-nowrap rounded-full border border-[#233041] bg-[#0C1520] px-3 py-1.5 text-[12px] text-[#B8C4D4] transition-colors hover:border-[#3C4D64] aria-pressed:border-[#E5093A] aria-pressed:bg-[#E5093A] aria-pressed:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFBD75]"

  const panelProps = {
    seasons: facets.seasons,
    total: initialTotal,
    activeSeasons: state.seasons,
    onSelect: (v: string) => change("seasons", v),
    onClear: clearAll,
    hasFilters,
  }

  // Xtream-style left rail — language / years / seasons groups with live counts.
  const sidebarGroups: SidebarGroup[] = []
  if (facets.languages.length > 0) {
    sidebarGroups.push({
      label: "Language",
      entries: facets.languages.slice(0, 16).map((l) => ({ key: `l:${l.code}`, label: langLabel(l.code), count: l.count })),
    })
  }
  if (facets.years.length > 0) {
    sidebarGroups.push({
      label: "Years",
      entries: facets.years.slice(0, 12).map((y) => ({ key: `y:${y.year}`, label: String(y.year), count: y.count })),
    })
  }
  if (facets.seasons.length > 0) {
    sidebarGroups.push({
      label: "Seasons",
      entries: facets.seasons
        .filter((s) => s.seasons >= 1 && s.seasons <= 10)
        .map((s) => ({
          key: `s:${s.seasons}`,
          label: `${s.seasons} season${s.seasons === 1 ? "" : "s"}+`,
          count: s.count,
        })),
    })
  }
  const sidebarActiveKey =
    state.language !== "" ? `l:${state.language}` : state.year !== "" ? `y:${state.year}` : state.seasons !== "" ? `s:${state.seasons}` : ""
  const sidebarSelect = (key: string) => {
    if (key === "") {
      clearAll()
      return
    }
    const sep = key.indexOf(":")
    const kind = key.slice(0, sep)
    const value = key.slice(sep + 1)
    if (kind === "l") change("language", value)
    else if (kind === "y") change("year", value)
    else if (kind === "s") change("seasons", value)
  }

  return (
    <>
      <div
        className={
          hasSeasonData
            ? "grid items-start gap-6 lg:grid-cols-[276px_minmax(0,1fr)_246px]"
            : "grid items-start gap-6 lg:grid-cols-[276px_minmax(0,1fr)]"
        }
      >
        {/* Xtream-style category rail (desktop) — chips remain below lg */}
        <div className="hidden lg:block">
          <CatalogSidebar
            title="Categories"
            totalCount={initialTotal}
            totalLabel="series"
            allLabel="All Series"
            groups={sidebarGroups}
            activeKey={sidebarActiveKey}
            onSelect={sidebarSelect}
            onReset={clearAll}
            hasSelection={hasFilters}
            searchPlaceholder="Search categories..."
          />
        </div>
        <div className="min-w-0">
          {/* language chips (mobile/tablet — the desktop rail replaces them) */}
          <nav id="languages" aria-label="Series languages" className="scroll-mt-24 pb-1 pt-5 lg:hidden">
            <div className="flex max-h-[130px] flex-wrap gap-2 overflow-auto">
              <button type="button" aria-pressed={state.language === ""} onClick={() => change("language", "")} className={chipClasses}>
                All languages
              </button>
              {facets.languages.map((l) => (
                <button
                  key={l.code}
                  type="button"
                  aria-pressed={state.language === l.code}
                  onClick={() => change("language", l.code)}
                  className={chipClasses}
                >
                  {l.code} <span className="opacity-60">{l.count.toLocaleString("en-US")}</span>
                </button>
              ))}
            </div>
          </nav>

          {/* catalogue heading + count */}
          <div id="catalogue" className="mb-4 mt-6 flex flex-wrap items-center justify-between gap-3.5 scroll-mt-24">
            <h2 className="m-0 text-[20px] font-bold tracking-[-0.5px] text-[#F7F7F8]">Explore web series</h2>
            <small aria-live="polite" className="text-[12px] text-[#94A2B5]">
              {loading ? "Loading…" : `${total.toLocaleString("en-US")} series`}
            </small>
          </div>

          {/* toolbar */}
          <div className="mb-5 flex flex-wrap gap-2">
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              aria-label="Search web series"
              placeholder="Search web series…"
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
              aria-label="Sort series"
              className={`max-w-[175px] lg:hidden ${selectClasses}`}
            >
              <option value="title">Title A–Z</option>
              <option value="year">Newest release</option>
            </select>
            {hasSeasonData && (
              <button type="button" onClick={() => setDrawerOpen(true)} className={`lg:hidden ${selectClasses}`}>
                Seasons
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
            <div role="alert" className="rounded-[12px] border border-[#233041] bg-[#0C1420] p-[18px] text-[#94A2B5]">
              <strong className="mb-1.5 block text-white">Something went wrong loading the catalogue.</strong>
              The catalogue could not be reached. Please try again.
              <div className="mt-3">
                <button type="button" onClick={() => setReloadNonce((n) => n + 1)} className={selectClasses}>
                  Retry
                </button>
              </div>
            </div>
          ) : !loading && items.length === 0 ? (
            <div role="status" className="rounded-[12px] border border-[#233041] bg-[#0C1420] p-[18px] text-[#94A2B5]">
              <strong className="mb-1.5 block text-white">No series match this selection.</strong>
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
                {items.map((s) => (
                  <SeriesCard key={`${s.id}-${s.title}`} series={s} />
                ))}
              </div>

              {/* pagination */}
              {pages > 1 && (
                <nav aria-label="Catalogue pages" className="my-6 flex items-center justify-center gap-4">
                  <button type="button" disabled={page <= 1 || loading} onClick={() => goToPage(page - 1)} className={selectClasses}>
                    ‹ Prev
                  </button>
                  <span aria-live="polite" aria-atomic="true" className="text-[13px] text-[#B9C6D7]">
                    Page {page} / {pages}
                  </span>
                  <button type="button" disabled={page >= pages || loading} onClick={() => goToPage(page + 1)} className={selectClasses}>
                    Next ›
                  </button>
                </nav>
              )}
            </div>
          )}
        </div>

        {/* desktop season-collections sidebar — real data only */}
        {hasSeasonData && (
          <div className="hidden lg:block">
            <WebseriesSeasonsPanel {...panelProps} />
          </div>
        )}
      </div>

      {/* mobile season-collections drawer — real data only */}
      {hasSeasonData && (
        <div className="lg:hidden">
          <WebseriesSeasonsPanel {...panelProps} mobileOpen={drawerOpen} onCloseMobile={() => setDrawerOpen(false)} />
        </div>
      )}
    </>
  )
}
