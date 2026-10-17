"use client"

import { useMemo, useRef, useState } from "react"
import { ChevronRight, X } from "lucide-react"
import { flagFromCode } from "@/lib/visuals"
import { cn } from "@/lib/utils"
import type { FacetCountry } from "@/lib/live-tv-types"

/**
 * LiveTvCountryList — the scrollable, searchable country chooser used by
 * BOTH the desktop sticky sidebar and the mobile filter drawer.
 *
 * Every row is a real catalogue country with its real channel count
 * (computed server-side from the eligible pool). Listbox semantics with
 * aria-selected, Up/Down arrow roving focus, and type-to-filter via the
 * search input above.
 */
export function LiveTvCountryList({
  countries,
  total,
  active,
  onSelect,
}: {
  countries: FacetCountry[]
  total: number
  active: string // "all" or a country code
  onSelect: (code: string) => void
}) {
  const [query, setQuery] = useState("")
  const listRef = useRef<HTMLDivElement>(null)

  const options = useMemo(() => {
    const all = { code: "all", name: "All Countries", count: total }
    const q = query.trim().toLowerCase()
    const rest = q ? countries.filter((c) => c.name.toLowerCase().includes(q)) : countries
    return [all, ...rest]
  }, [countries, total, query])

  const activeIndex = Math.max(0, options.findIndex((o) => o.code === active))

  const onKeyDown = (e: React.KeyboardEvent) => {
    const dir = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0
    if (!dir) return
    e.preventDefault()
    const next = (activeIndex + dir + options.length) % options.length
    const rows = listRef.current?.querySelectorAll<HTMLButtonElement>("[role='option']")
    rows?.[next]?.focus()
  }

  const focusIndex = (idx: number) => {
    const rows = listRef.current?.querySelectorAll<HTMLButtonElement>("[role='option']")
    rows?.[idx]?.focus()
  }

  return (
    <>
      <div className="relative mb-3">
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8993A3]"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search countries…"
          aria-label="Search countries"
          className="w-full rounded-full border border-white/10 bg-[#04070B]/60 py-2.5 pl-10 pr-3 text-xs text-[#F7F7F8] placeholder:text-[#8993A3]/70 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#E5093A]"
        />
      </div>

      <div
        ref={listRef}
        role="listbox"
        aria-label="Filter by country"
        onKeyDown={onKeyDown}
        className="max-h-[520px] overflow-y-auto pr-0.5 [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.15)_transparent]"
      >
        {options.length === 0 && (
          <p className="px-2 py-4 text-xs text-[#8993A3]">No countries match your search.</p>
        )}
        {options.map((o) => {
          const selected = o.code === active
          const idx = options.indexOf(o)
          return (
            <button
              key={o.code}
              type="button"
              role="option"
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              onClick={() => onSelect(o.code)}
              onKeyDown={(e) => {
                if (e.key === "Home" || e.key === "End") {
                  e.preventDefault()
                  focusIndex(e.key === "Home" ? 0 : options.length - 1)
                }
              }}
              className={cn(
                "flex w-full items-center gap-2.5 rounded-xl border-0 border-b border-white/[0.07] px-2 py-2.5 text-left text-xs font-semibold transition-colors last:border-b-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#E5093A]",
                selected ? "bg-[#E5093A]/15 text-white" : "text-[#C6CBD4] hover:bg-white/5 hover:text-white"
              )}
            >
              <span className="grid h-[22px] w-[27px] flex-none place-items-center rounded-md bg-[#111A27] text-[14px]" aria-hidden>
                {o.code === "all" ? "🌐" : flagFromCode(o.code === "INT" ? null : o.code)}
              </span>
              <span className="min-w-0 flex-1 truncate">{o.name}</span>
              <span className="flex-none text-[11px] font-medium text-[#8993A3]">
                {o.count.toLocaleString("en-US")}
              </span>
              <ChevronRight className="h-3.5 w-3.5 flex-none text-[#8993A3]/60" aria-hidden />
            </button>
          )
        })}
      </div>
    </>
  )
}

/**
 * LiveTvCountrySidebar — desktop sticky panel (hidden below lg; the mobile
 * drawer exposes the same list). Shows the clear-filters affordance when
 * any filter is active.
 */
export function LiveTvCountrySidebar({
  countries,
  total,
  activeCountry,
  activeCategoryLabel,
  onSelectCountry,
  onClear,
  hasFilters,
}: {
  countries: FacetCountry[]
  total: number
  activeCountry: string
  activeCategoryLabel: string | null
  onSelectCountry: (code: string) => void
  onClear: () => void
  hasFilters: boolean
}) {
  return (
    <aside
      aria-labelledby="countries-title"
      className="sticky top-[76px] max-h-[calc(100vh-96px)] overflow-y-auto rounded-[20px] border border-white/10 bg-gradient-to-b from-[#111A27]/90 to-[#0D1520]/95 p-4 shadow-[0_22px_80px_rgba(0,0,0,0.3)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      <div className="mb-3.5 flex items-center justify-between gap-2.5">
        <h2 id="countries-title" className="text-[15px] font-bold tracking-[-0.02em] text-[#F7F7F8]">
          All Countries
        </h2>
        <span
          className="rounded-full border border-[#E5093A]/30 bg-[#E5093A]/15 px-2 py-1 text-[10px] font-extrabold text-[#FF5B78]"
          aria-label={`${total.toLocaleString("en-US")} channels available`}
        >
          {total.toLocaleString("en-US")}
        </span>
      </div>

      <LiveTvCountryList
        countries={countries}
        total={total}
        active={activeCountry}
        onSelect={onSelectCountry}
      />

      {hasFilters && (
        <button
          type="button"
          onClick={onClear}
          className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-xs font-bold text-[#C6CBD4] transition-colors hover:border-[#E5093A]/40 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5093A]"
        >
          <X className="h-3.5 w-3.5" aria-hidden />
          Clear filters{activeCategoryLabel ? ` (${activeCategoryLabel})` : ""}
        </button>
      )}
    </aside>
  )
}
