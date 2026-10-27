"use client"

import { memo, useState } from "react"
import { BadgeCheck, Heart, Play } from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { navigate } from "@/lib/router"
import { flagFromCode } from "@/lib/visuals"
import { useStreamPlay } from "@/lib/store"
import { ChannelLogo } from "./channel-logo"
import type { ChannelListItem } from "@/lib/types"

interface ChannelCardProps {
  channel: ChannelListItem
  countryName?: string
  className?: string
  eager?: boolean
  /** "tile" = 16:9 landscape card (default); "poster" = 2:3 card matching the
   *  VOD PosterCard footprint so home rails look uniform. */
  variant?: "tile" | "poster"
}

function ChannelCardInner({ channel, countryName, className, variant = "tile" }: ChannelCardProps) {
  const favs = useStreamPlay((s) => s.favs)
  const toggleFav = useStreamPlay((s) => s.toggleFav)
  const isFav = favs.includes(channel.id)

  const open = () => navigate(`#/watch/${encodeURIComponent(channel.id)}`)

  const onFav = (e: React.MouseEvent) => {
    e.stopPropagation()
    toggleFav(channel.id)
    if (!isFav) toast.success(`${channel.name} saved to favorites`)
  }

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Watch ${channel.name}`}
      onClick={open}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault()
          open()
        }
      }}
      className={cn(
        "group relative cursor-pointer overflow-hidden rounded-xl border border-white/8 bg-card",
        "transition-all duration-300 ease-out hover:-translate-y-1 hover:border-rose-400/40",
        "hover:shadow-[0_18px_50px_-12px_oklch(0.55_0.25_305/0.45)] focus-visible:outline-2 focus-visible:outline-ring",
        variant === "poster" && "flex aspect-[2/3] w-full flex-col",
        className
      )}
    >
      {/* logo zone — 16:9 tile in "tile" variant; flexible top block in "poster" */}
      <div
        className={cn(
          "relative w-full overflow-hidden bg-[oklch(0.13_0.01_300)]",
          variant === "tile" ? "aspect-video" : "min-h-0 flex-1"
        )}
      >
        {/* ambient glow */}
        <div className="absolute inset-0 bg-[radial-gradient(80%_80%_at_50%_20%,oklch(1_0_0/0.05),transparent_70%)]" />

        <ChannelLogo
          logo={channel.logo}
          name={channel.name}
          className="absolute inset-0 p-4 transition-transform duration-500 group-hover:scale-105"
          imgClassName={cn(
            "scale-[0.72] group-hover:scale-[0.8]",
            variant === "poster" && "max-h-[70%] max-w-[70%]"
          )}
        />

        {/* hover veil + play */}
        <div className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 backdrop-blur-[2px] transition-opacity duration-300 group-hover:opacity-100">
          <div className="flex h-14 w-14 scale-75 items-center justify-center rounded-full bg-gradient-to-br from-[#E5093A] to-[#C20442] shadow-lg shadow-rose-900/40 transition-transform duration-300 group-hover:scale-100">
            <Play className="ml-0.5 h-6 w-6 fill-white text-white" />
          </div>
        </div>

        {/* top-left: live + verified */}
        <div className="absolute left-2 top-2 flex items-center gap-1.5">
          <span className="flex items-center gap-1.5 rounded-md bg-black/55 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-widest text-white backdrop-blur-sm">
            <span className="live-dot h-1.5 w-1.5 rounded-full bg-red-500" />
            LIVE
          </span>
          {channel.verified === 1 && (
            <span title="Verified in the Free-TV curated playlist">
              <BadgeCheck className="h-4 w-4 text-amber-400 drop-shadow" />
            </span>
          )}
          {channel.health === 1 && (
            <span
              title="Manifest check confirmed this channel working recently"
              className="flex items-center gap-1 rounded-md bg-black/55 px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wide text-emerald-300 backdrop-blur-sm"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              OK
            </span>
          )}
        </div>

        {/* top-right: favorite */}
        <button
          aria-label={isFav ? "Remove from favorites" : "Add to favorites"}
          onClick={onFav}
          className={cn(
            "absolute right-2 top-2 rounded-full p-1.5 backdrop-blur-sm transition-all",
            isFav
              ? "bg-rose-500/25 text-rose-300 opacity-100"
              : "bg-black/45 text-white/70 opacity-0 hover:text-white group-hover:opacity-100 focus-visible:opacity-100"
          )}
        >
          <Heart className={cn("h-4 w-4", isFav && "fill-rose-400 text-rose-400")} />
        </button>

        {/* quality chip */}
        {channel.quality && (
          <span className="absolute bottom-2 right-2 rounded-md bg-black/55 px-1.5 py-0.5 font-mono text-[10px] font-medium text-emerald-300 backdrop-blur-sm">
            {channel.quality}
          </span>
        )}
      </div>

      {/* footer */}
      <div
        className={cn(
          "flex items-center gap-2 px-3 py-2.5",
          variant === "poster" && "flex-none border-t border-white/8 bg-card"
        )
      }>
        <span className="text-base leading-none">{flagFromCode(channel.country)}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-foreground/95">{channel.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {countryName ?? (channel.country || "International")}
            {channel.categories.length > 0 && (
              <span className="text-muted-foreground/60"> · {channel.categories[0]}</span>
            )}
          </p>
        </div>
        {channel.nsrc > 1 && (
          <span className="rounded bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
            ×{channel.nsrc}
          </span>
        )}
      </div>
    </div>
  )
}

export const ChannelCard = memo(ChannelCardInner)
