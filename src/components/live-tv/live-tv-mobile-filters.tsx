"use client"

import { useEffect, useRef } from "react"
import { X } from "lucide-react"
import { LiveTvCategoryFilters } from "@/components/live-tv/live-tv-category-filters"
import { LiveTvCountryList } from "@/components/live-tv/live-tv-country-sidebar"
import type { FacetCategory, FacetCountry } from "@/lib/live-tv-types"

/**
 * LiveTvMobileFilters — the below-lg replacement for the desktop country
 * sidebar: a right-side drawer holding the same searchable country list
 * plus the category chips. Escape closes, backdrop closes, body scroll is
 * locked while open, focus moves into the dialog on open.
 */
export function LiveTvMobileFilters({
  open,
  onClose,
  categories,
  countries,
  total,
  activeCategory,
  activeCountry,
  onSelectCategory,
  onSelectCountry,
  onClear,
}: {
  open: boolean
  onClose: () => void
  categories: FacetCategory[]
  countries: FacetCountry[]
  total: number
  activeCategory: string
  activeCountry: string
  onSelectCategory: (key: string) => void
  onSelectCountry: (code: string) => void
  onClear: () => void
}) {
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    document.addEventListener("keydown", onKey)
    const prevOverflow = document.documentElement.style.overflow
    document.documentElement.style.overflow = "hidden"
    closeRef.current?.focus()
    return () => {
      document.removeEventListener("keydown", onKey)
      document.documentElement.style.overflow = prevOverflow
    }
  }, [open, onClose])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Filter channels">
      <button
        type="button"
        aria-label="Close filters"
        onClick={onClose}
        className="absolute inset-0 h-full w-full cursor-default bg-black/60 backdrop-blur-sm"
        tabIndex={-1}
      />
      <div className="absolute inset-y-0 right-0 flex w-[min(340px,88vw)] flex-col border-l border-white/10 bg-[#070B12] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-4">
          <h2 className="text-sm font-bold tracking-tight text-[#F7F7F8]">Filter channels</h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close filters"
            className="grid h-8 w-8 place-items-center rounded-full border border-white/15 text-[#C6CBD4] transition-colors hover:border-white/35 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5093A]"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          <h3 className="mb-1 text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#8993A3]">
            Category
          </h3>
          <LiveTvCategoryFilters
            categories={categories}
            total={total}
            active={activeCategory}
            onSelect={onSelectCategory}
            loading={false}
          />

          <h3 className="mb-2.5 mt-6 text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#8993A3]">
            Country
          </h3>
          <LiveTvCountryList
            countries={countries}
            total={total}
            active={activeCountry}
            onSelect={onSelectCountry}
          />
        </div>

        <div className="border-t border-white/10 p-4">
          <button
            type="button"
            onClick={onClear}
            className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-3 text-xs font-bold text-[#C6CBD4] transition-colors hover:border-[#E5093A]/40 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5093A]"
          >
            Clear all filters
          </button>
        </div>
      </div>
    </div>
  )
}
