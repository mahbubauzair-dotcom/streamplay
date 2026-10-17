"use client"

import Link from "next/link"
import { Heart, Play } from "lucide-react"
import { ChannelLogo } from "@/components/tv/channel-logo"
import { useStreamPlay } from "@/lib/store"
import { flagFromCode } from "@/lib/visuals"
import { categoryLabel } from "@/lib/seo/site"
import { countryName } from "@/lib/country-names"
import { cn } from "@/lib/utils"
import type { ChannelListItem } from "@/lib/types"

/**
 * LiveTvChannelCard — one real catalog channel (verified pool).
 *
 * - Logo comes from the catalog via the existing ChannelLogo component
 *   (direct → same-origin relay → deterministic initials fallback; no
 *   random placeholder imagery ever).
 * - Play uses the EXISTING player flow: a real link to /watch/:id, which
 *   boots the app shell and the existing HLS.js VideoPlayer. Nothing about
 *   playback is re-implemented here.
 * - The heart writes to the same persisted favorites store the in-app
 *   "My List" uses (streamplay:favs) — saves made here show up in the app.
 * - Quality badge only renders when the catalog actually lists a quality.
 */
export function LiveTvChannelCard({ channel }: { channel: ChannelListItem }) {
  const favs = useStreamPlay((s) => s.favs)
  const toggleFav = useStreamPlay((s) => s.toggleFav)
  const isFav = favs.includes(channel.id)

  const watchHref = `/watch/${encodeURIComponent(channel.id)}`
  const country = countryName(channel.country)
  const category = channel.categories[0] ? categoryLabel(channel.categories[0]) : null

  return (
    <article className="group relative min-w-0 overflow-hidden rounded-[15px] border border-white/10 bg-gradient-to-b from-[#111A27]/85 to-[#0D1520]/95 transition-all duration-200 hover:-translate-y-[3px] hover:border-[#E5093A]/50 focus-within:border-[#E5093A]/50">
      <div className="relative aspect-[1.62/1] overflow-hidden rounded-t-[14px] bg-gradient-to-br from-[#162131] via-[#0D1520] to-[#111A27]">
        <ChannelLogo
          logo={channel.logo}
          name={channel.name}
          className="absolute inset-0 h-full w-full object-contain p-4"
          fallbackClassName="absolute inset-0 h-full w-full"
        />
        {/* sheen */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(145deg,transparent_40%,rgba(255,255,255,0.07),transparent_70%)]"
        />
        <span
          className="absolute left-2 top-2 z-[2] rounded-md bg-[#E5093A] px-1.5 py-1 text-[8px] font-extrabold tracking-[0.08em] text-white"
          aria-hidden
        >
          LIVE
        </span>
        {channel.quality && (
          <span className="absolute right-2 top-2 z-[2] rounded-md bg-black/65 px-1.5 py-1 font-mono text-[9px] font-bold text-[#FFD04A]">
            {channel.quality}
          </span>
        )}
        <span className="sr-only">{`Live channel: ${channel.name}`}</span>
      </div>

      <div className="flex items-center justify-between gap-2 px-3 pb-3 pt-2.5">
        <div className="min-w-0">
          <Link
            href={watchHref}
            title={`${channel.name} — ${channel.nsrc} source${channel.nsrc === 1 ? "" : "s"}`}
            className="block truncate text-[12.5px] font-semibold text-[#F7F7F8] transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5093A]"
          >
            {channel.name}
          </Link>
          <p className="mt-1 truncate text-[10px] text-[#8993A3]">
            <span aria-hidden>{flagFromCode(channel.country)}</span>{" "}
            <span>{country}</span>
            {category && (
              <>
                <span aria-hidden> · </span>
                <span>{category}</span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-none items-center gap-1.5">
          <button
            type="button"
            onClick={() => toggleFav(channel.id)}
            aria-label={isFav ? `Remove ${channel.name} from My List` : `Add ${channel.name} to My List`}
            aria-pressed={isFav}
            className={cn(
              "flex h-8 w-8 items-center justify-center rounded-full border transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5093A]",
              isFav
                ? "border-[#E5093A]/60 bg-[#E5093A]/15 text-[#E5093A]"
                : "border-white/15 bg-black/30 text-[#8993A3] hover:border-white/35 hover:text-white"
            )}
          >
            <Heart className={cn("h-3.5 w-3.5", isFav && "fill-current")} aria-hidden />
          </button>
          <Link
            href={watchHref}
            aria-label={`Watch ${channel.name} live`}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-black/40 text-white transition-colors hover:border-[#E5093A] hover:bg-[#E5093A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5093A]"
          >
            <Play className="h-3.5 w-3.5 fill-current" aria-hidden />
          </Link>
        </div>
      </div>
    </article>
  )
}
