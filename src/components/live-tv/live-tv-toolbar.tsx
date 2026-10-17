"use client"

import { useEffect, useRef, useState } from "react"
import { Search, SlidersHorizontal, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { countryName } from "@/lib/country-names"
import { categoryLabel } from "@/lib/seo/site"

export type LiveTvSort = "relevance" | "name" | "country" | "category"

const SORT_OPTIONS: { value: LiveTvSort; label: string }[] = [
  { value: "relevance", label: "Featured" },
  { value: "name", label: "Name" },
  { value: "country", label: "Country" },
  { value: "category", label: "Category" },
]

/**
 * LiveTvToolbar — debounced channel search, sort control, live result
 * count, active-filter chips with clear-all, and the mobile filter-drawer
 * trigger. Sticky directly under the site header on mobile.
 */
export function LiveTvToolbar({
  searchInput,
  onSearchInput,
  sort,
  onSort,
  total,
  poolTotal,
  filtered,
  activeCategory,
  activeCountry,
  onRemoveCategory,
  onRemoveCountry,
  onClearAll,
  onOpenFilters,
}: {
  searchInput: string
  onSearchInput: (v: string) => void
  sort: LiveTvSort
  onSort: (s: LiveTvSort) => void
  total: number
  poolTotal: number
  filtered: boolean
  activeCategory: string | null // label, or null
  activeCountry: string | null // label, or null
  onRemoveCategory: () => void
  onRemoveCountry: () => void
  onClearAll: () => void
  onOpenFilters: () => void
}) {
  // local input state → committed through onSearchInput after 300ms debounce
  const [value, setValue] = useState(searchInput)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    setValue(searchInput)
  }, [searchInput])
  const onChange = (v: string) => {
    setValue(v)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => onSearchInput(v.trim()), 300)
  }
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])

  const activeCount = (activeCategory ? 1 : 0) + (activeCountry ? 1 : 0)

  return (
    <div className="sticky top-16 z-30 -mx-4 mb-4 space-y-3 border-b border-white/[0.07] bg-[#04070B]/92 px-4 py-3 backdrop-blur-md md:static md:mx-0 md:border-0 md:bg-transparent md:px-0 md:py-0 md:backdrop-blur-none">
      <div className="flex flex-wrap items-center gap-2.5 md:justify-between">
        {/* search */}
        <div className="relative min-w-0 flex-1 basis-[200px] md:max-w-[340px]">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8993A3]" aria-hidden />
          <input
            type="search"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder="Search channels…"
            aria-label="Search channels by name"
            className="w-full rounded-full border border-white/10 bg-[#0D1520]/80 py-2.5 pl-10 pr-8 text-xs text-[#F7F7F8] placeholder:text-[#8993A3]/70 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#E5093A]"
          />
          {value && (
            <button
              type="button"
              onClick={() => onChange("")}
              aria-label="Clear channel search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-[#8993A3] transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5093A]"
            >
              <X className="h-3.5 w-3.5" aria-hidden />
            </button>
          )}
        </div>

        <div className="flex flex-none items-center gap-2">
          {/* result count */}
          <p className="text-xs text-[#8993A3]" aria-live="polite">
            <span className="font-bold text-[#F7F7F8]">{total.toLocaleString("en-US")}</span>{" "}
            {total === 1 ? "channel" : "channels"}
            {filtered && <span className="hidden sm:inline"> of {poolTotal.toLocaleString("en-US")}</span>}
          </p>

          {/* sort */}
          <label className="hidden items-center gap-1.5 text-xs text-[#8993A3] sm:flex">
            Sort
            <select
              value={sort}
              onChange={(e) => onSort(e.target.value as LiveTvSort)}
              className="rounded-[10px] border border-white/10 bg-[#0D1520] px-2.5 py-2 text-xs font-semibold text-[#C6CBD4] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#E5093A]"
            >
              {SORT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>

          {/* mobile filters trigger */}
          <button
            type="button"
            onClick={onOpenFilters}
            className="relative flex items-center gap-1.5 rounded-[10px] border border-white/10 bg-[#0D1520] px-3 py-2 text-xs font-bold text-[#C6CBD4] transition-colors hover:border-white/25 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5093A] lg:hidden"
            aria-haspopup="dialog"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
            Filters
            {activeCount > 0 && (
              <span className="grid h-4 w-4 place-items-center rounded-full bg-[#E5093A] text-[9px] font-extrabold text-white">
                {activeCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* active filter chips */}
      {(activeCategory || activeCountry) && (
        <div className="flex flex-wrap items-center gap-2">
          {activeCategory && (
            <button
              type="button"
              onClick={onRemoveCategory}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E5093A]/50 bg-[#E5093A]/15 px-3 py-1.5 text-[11px] font-bold text-white transition-colors hover:bg-[#E5093A]/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5093A]"
              aria-label={`Remove category filter ${activeCategory}`}
            >
              {activeCategory}
              <X className="h-3 w-3" aria-hidden />
            </button>
          )}
          {activeCountry && (
            <button
              type="button"
              onClick={onRemoveCountry}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E5093A]/50 bg-[#E5093A]/15 px-3 py-1.5 text-[11px] font-bold text-white transition-colors hover:bg-[#E5093A]/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5093A]"
              aria-label={`Remove country filter ${activeCountry}`}
            >
              {activeCountry}
              <X className="h-3 w-3" aria-hidden />
            </button>
          )}
          <button
            type="button"
            onClick={onClearAll}
            className={cn(
              "inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[11px] font-bold text-[#C6CBD4]",
              "transition-colors hover:border-[#E5093A]/40 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5093A]"
            )}
          >
            <X className="h-3 w-3" aria-hidden /> Clear all
          </button>
        </div>
      )}
    </div>
  )
}

/** Resolve display labels for the active filter chips from facet keys. */
export function facetLabels(activeCategoryKey: string, activeCountryCode: string): {
  categoryLabel: string | null
  countryLabel: string | null
} {
  return {
    categoryLabel: activeCategoryKey !== "all" ? categoryLabel(activeCategoryKey) : null,
    countryLabel: activeCountryCode !== "all" ? countryName(activeCountryCode === "INT" ? null : activeCountryCode) : null,
  }
}
