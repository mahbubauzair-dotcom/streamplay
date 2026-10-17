"use client"

import { BadgeCheck } from "lucide-react"
import { LiveTvChannelCard } from "@/components/live-tv/live-tv-channel-card"
import type { ChannelListItem } from "@/lib/types"

/**
 * LiveTvFeaturedRail — horizontal rail of admin-curated featured channels
 * (data/meta.json "featured" ids ∩ eligible pool — a real editorial
 * selection, no invented popularity). Shown only when no filter or search
 * is active so it never competes with filtered results.
 */
export function LiveTvFeaturedRail({ channels }: { channels: ChannelListItem[] }) {
  if (channels.length === 0) return null
  return (
    <section aria-labelledby="featured-title" className="mt-7">
      <div className="mb-3 flex items-center gap-2.5">
        <span aria-hidden className="h-[21px] w-1 rounded-full bg-[#E5093A]" />
        <h2 id="featured-title" className="text-[17px] font-bold tracking-[-0.02em] text-[#F7F7F8]">
          Featured Channels
        </h2>
        {channels.length > 0 && (
          <span className="flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
            <BadgeCheck className="h-3 w-3" aria-hidden /> Editor picks
          </span>
        )}
      </div>
      <ul className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {channels.map((ch) => (
          <li key={ch.id} className="w-[46%] flex-none snap-start sm:w-[220px]">
            <LiveTvChannelCard channel={ch} />
          </li>
        ))}
      </ul>
    </section>
  )
}
