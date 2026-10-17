"use client"

import { useRef } from "react"
import { cn } from "@/lib/utils"
import type { FacetCategory } from "@/lib/live-tv-types"

/**
 * LiveTvCategoryFilters — horizontal category chip bar, built dynamically
 * from real channel counts (facets are computed server-side from the
 * eligible catalog pool; "All" is the pool size). Single-select listbox
 * semantics: role=listbox/option with aria-selected, roving focus with
 * Left/Right arrow keys, Home/End jumps.
 */
export function LiveTvCategoryFilters({
  categories,
  total,
  active,
  onSelect,
  loading,
}: {
  categories: FacetCategory[]
  total: number
  active: string // "all" or a category key
  onSelect: (key: string) => void
  loading: boolean
}) {
  const listRef = useRef<HTMLDivElement>(null)

  const options = [{ key: "all", label: "All", count: total }, ...categories]
  const activeIndex = Math.max(0, options.findIndex((o) => o.key === active))

  const onKeyDown = (e: React.KeyboardEvent) => {
    const dir = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0
    if (e.key === "Home" || e.key === "End") {
      e.preventDefault()
      const idx = e.key === "Home" ? 0 : options.length - 1
      focusOption(idx)
      const opt = options[idx]
      if (opt) onSelect(opt.key)
      return
    }
    if (!dir) return
    e.preventDefault()
    const next = (activeIndex + dir + options.length) % options.length
    focusOption(next)
    onSelect(options[next].key)
  }

  const focusOption = (idx: number) => {
    const buttons = listRef.current?.querySelectorAll<HTMLButtonElement>("[role='option']")
    buttons?.[idx]?.focus()
  }

  return (
    <div
      ref={listRef}
      role="listbox"
      aria-label="Filter live TV channels by category"
      aria-orientation="horizontal"
      onKeyDown={onKeyDown}
      className={cn(
        "flex gap-2 overflow-x-auto pb-1 pt-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        loading && "opacity-60"
      )}
    >
      {options.map((o) => {
        const selected = o.key === active
        return (
          <button
            key={o.key}
            type="button"
            role="option"
            aria-selected={selected}
            tabIndex={o.key === active ? 0 : -1}
            onClick={() => onSelect(o.key)}
            className={cn(
              "flex-none rounded-full border px-3.5 py-2 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5093A]",
              selected
                ? "border-[#E5093A]/60 bg-[#E5093A]/20 text-white"
                : "border-white/10 bg-[#0D1520]/75 text-[#8993A3] hover:border-[#E5093A]/40 hover:text-white"
            )}
          >
            {o.label}
            <span
              className={cn(
                "ml-1.5 text-[10px] font-semibold",
                selected ? "text-[#FF5B78]" : "text-[#8993A3]/70"
              )}
            >
              {o.count.toLocaleString("en-US")}
            </span>
          </button>
        )
      })}
    </div>
  )
}
