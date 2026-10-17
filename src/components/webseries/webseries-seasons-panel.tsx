"use client"

import { useEffect, useRef, useState } from "react"

export interface SeasonFacet {
  seasons: number
  count: number
}

const seasonLabel = (n: number) => `${n} season${n === 1 ? "" : "s"}`

/**
 * WebseriesSeasonsPanel — season-collection filter for /webseries/.
 *
 * REAL DATA ONLY: each row is a genuine per-series season count from the
 * catalogue's episode listings (COUNT(DISTINCT season) per series); series
 * without episode-level rows never enter a collection and counts are never
 * padded. Includes a mobile drawer variant with focus trap + Escape
 * handling (same pattern as the Live TV country drawer).
 */
export function WebseriesSeasonsPanel({
  seasons,
  total,
  activeSeasons,
  onSelect,
  onClear,
  hasFilters,
  mobileOpen,
  onCloseMobile,
}: {
  seasons: SeasonFacet[]
  total: number
  activeSeasons: string
  onSelect: (seasons: string) => void
  onClear: () => void
  hasFilters: boolean
  mobileOpen?: boolean
  onCloseMobile?: () => void
}) {
  const [query, setQuery] = useState("")
  const drawerRef = useRef<HTMLDivElement>(null)
  const returnFocusRef = useRef<HTMLElement | null>(null)

  // focus management for the mobile drawer
  useEffect(() => {
    if (!mobileOpen) return
    returnFocusRef.current = document.activeElement as HTMLElement | null
    drawerRef.current?.querySelector<HTMLInputElement>("input")?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseMobile?.()
      if (e.key === "Tab" && drawerRef.current) {
        const els = [...drawerRef.current.querySelectorAll<HTMLElement>("button, input")].filter(
          (x) => x.offsetParent !== null
        )
        if (!els.length) return
        const first = els[0]
        const last = els[els.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("keydown", onKey)
      returnFocusRef.current?.focus()
    }
  }, [mobileOpen, onCloseMobile])

  const q = query.trim().toLowerCase()
  const filtered = seasons.filter((s) => seasonLabel(s.seasons).toLowerCase().includes(q))

  const list = (idsSuffix: string) => (
    <div className="max-h-[420px] overflow-auto" aria-label="Filter by season collection">
      <button
        type="button"
        id={`seasons-all-${idsSuffix}`}
        aria-pressed={activeSeasons === ""}
        onClick={() => {
          onClear()
          onCloseMobile?.()
        }}
        className="mb-1 flex w-full items-center justify-between rounded-[7px] border-0 bg-transparent px-[9px] py-3 text-left text-[13px] text-[#E7EDF5] data-[active=true]:bg-[#E5093A]/10 data-[active=true]:text-[#FF7894] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFBD75]"
        data-active={activeSeasons === ""}
      >
        All series <small className="text-[#94A2B5]">{total.toLocaleString("en-US")}</small>
      </button>
      {filtered.map((s) => (
        <button
          key={s.seasons}
          type="button"
          aria-pressed={activeSeasons === String(s.seasons)}
          onClick={() => {
            onSelect(String(s.seasons))
            onCloseMobile?.()
          }}
          className="flex w-full items-center justify-between rounded-[7px] border-0 border-b border-white/5 bg-transparent px-[9px] py-3 text-left text-[13px] text-[#DCE4EE] aria-pressed:bg-[#E5093A]/10 aria-pressed:text-[#FF7894] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFBD75]"
        >
          {seasonLabel(s.seasons)} <small className="text-[#94A2B5]">{s.count.toLocaleString("en-US")}</small>
        </button>
      ))}
      {filtered.length === 0 && (
        <p className="px-2 py-3 text-[12px] text-[#94A2B5]">No collections match “{query}”.</p>
      )}
    </div>
  )

  const searchInput = (id: string) => (
    <input
      id={id}
      type="search"
      value={query}
      onChange={(e) => setQuery(e.target.value)}
      placeholder="Search collections…"
      aria-label="Search collections"
      className="w-full rounded-[10px] border border-[#233041] bg-[#09111B] px-3.5 py-2.5 text-[12px] text-[#F7F7F8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFBD75]"
    />
  )

  const note = (
    <p className="mt-3 text-[11px] leading-[1.7] text-[#94A2B5]">
      Season counts come from the catalogue&apos;s real episode listings. Series without episode-level
      data are not part of a season collection.
    </p>
  )

  const clearButton = hasFilters ? (
    <button
      type="button"
      onClick={onClear}
      className="mt-3 rounded-[10px] border border-[#233041] bg-transparent px-3 py-2 text-[11px] text-[#94A2B5] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFBD75]"
    >
      Clear all filters
    </button>
  ) : null

  return (
    <>
      {/* desktop sticky panel */}
      <aside
        aria-label="Season collections"
        className="sticky top-[100px] hidden rounded-[17px] border border-[#233041] p-5 lg:block"
        style={{ background: "linear-gradient(#111D2B,#09111B)" }}
      >
        <h2 className="m-0 text-[16px] font-bold text-[#F7F7F8]">◎ Browse by seasons</h2>
        <div className="my-4">{searchInput("seasons-search-desktop")}</div>
        {list("desktop")}
        {clearButton}
        {note}
      </aside>

      {/* mobile drawer */}
      {mobileOpen && (
        <div
          ref={drawerRef}
          role="dialog"
          aria-modal="true"
          aria-label="Season collections"
          className="fixed bottom-3 right-3 top-3 z-50 w-[min(340px,calc(100vw-24px))] overflow-auto rounded-[17px] border border-[#233041] bg-[#0C1420] p-5 shadow-[0_0_0_100vmax_rgba(0,0,0,0.7)] lg:hidden"
        >
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close season collections"
            className="float-right rounded-[10px] border border-[#233041] bg-[#101A28] px-3 py-1.5 text-[12px] text-[#E7EDF5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFBD75]"
          >
            ✕
          </button>
          <h2 className="mt-5 text-[16px] font-bold text-[#F7F7F8]">◎ Browse by seasons</h2>
          <div className="my-4">{searchInput("seasons-search-mobile")}</div>
          {list("mobile")}
          {clearButton}
          {note}
        </div>
      )}
    </>
  )
}
