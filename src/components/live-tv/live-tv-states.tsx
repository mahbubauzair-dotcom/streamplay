"use client"

import { AlertTriangle, SearchX, X } from "lucide-react"
import { cn } from "@/lib/utils"

/** Grid of shimmer skeleton cards shown while a page of channels loads. */
export function LiveTvLoadingState({ count = 12 }: { count?: number }) {
  return (
    <div
      aria-hidden
      className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4"
      role="status"
      aria-label="Loading channels"
    >
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="overflow-hidden rounded-[15px] border border-white/10 bg-[#0D1520]/60">
          <div className="shimmer aspect-[1.62/1] w-full" />
          <div className="space-y-2 p-3">
            <div className="shimmer h-3.5 w-3/4 rounded" />
            <div className="shimmer h-2.5 w-1/2 rounded" />
          </div>
        </div>
      ))}
    </div>
  )
}

/** Honest empty state — filters can genuinely exclude every channel. */
export function LiveTvEmptyState({ onClear, hasFilters }: { onClear: () => void; hasFilters: boolean }) {
  return (
    <div className="rounded-2xl border border-dashed border-white/15 px-6 py-14 text-center">
      <SearchX className="mx-auto h-8 w-8 text-[#8993A3]/70" aria-hidden />
      <p className="mt-4 text-sm font-semibold text-[#F7F7F8]">
        No channels match these filters
      </p>
      <p className="mx-auto mt-1.5 max-w-[420px] text-xs leading-relaxed text-[#8993A3]">
        Try a different category or country combination{hasFilters ? ", or clear the filters to see the full verified catalogue" : ""}.
      </p>
      {hasFilters && (
        <button
          type="button"
          onClick={onClear}
          className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-br from-[#E5093A] to-[#B90732] px-4 py-2.5 text-xs font-bold text-white shadow-[0_8px_25px_rgba(229,9,58,0.25)] transition-transform hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5093A]"
        >
          <X className="h-3.5 w-3.5" aria-hidden /> Clear all filters
        </button>
      )}
    </div>
  )
}

/** Network/API failure state with a real retry action. */
export function LiveTvErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="rounded-2xl border border-[#E5093A]/30 bg-[#E5093A]/[0.06] px-6 py-14 text-center">
      <AlertTriangle className="mx-auto h-8 w-8 text-[#FF5B78]" aria-hidden />
      <p className="mt-4 text-sm font-semibold text-[#F7F7F8]">Could not load channels</p>
      <p className="mx-auto mt-1.5 max-w-[420px] text-xs leading-relaxed text-[#8993A3]">
        The catalogue request failed. This is usually temporary — check your connection and retry.
      </p>
      <button
        type="button"
        onClick={onRetry}
        className={cn(
          "mt-5 inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06]",
          "px-4 py-2.5 text-xs font-bold text-white transition-colors hover:border-white/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5093A]"
        )}
      >
        Retry
      </button>
    </div>
  )
}
