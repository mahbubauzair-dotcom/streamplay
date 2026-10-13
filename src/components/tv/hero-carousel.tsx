"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { BadgeCheck, ChevronLeft, ChevronRight, Heart, Play, SignalHigh } from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { navigate } from "@/lib/router"
import { flagFromCode } from "@/lib/visuals"
import { useStreamPlay } from "@/lib/store"
import { ChannelLogo } from "./channel-logo"
import type { ChannelListItem } from "@/lib/types"

const ROTATE_MS = 8000

interface HeroCarouselProps {
  channels: ChannelListItem[]
  categoryNames: Record<string, string>
  countryNames: Record<string, string>
}

export function HeroCarousel({ channels, categoryNames, countryNames }: HeroCarouselProps) {
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const favs = useStreamPlay((s) => s.favs)
  const toggleFav = useStreamPlay((s) => s.toggleFav)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)

  const next = useCallback(() => setIndex((i) => (i + 1) % channels.length), [channels.length])
  const prev = useCallback(
    () => setIndex((i) => (i - 1 + channels.length) % channels.length),
    [channels.length]
  )

  useEffect(() => {
    if (paused || channels.length <= 1) return
    timer.current = setInterval(next, ROTATE_MS)
    return () => {
      if (timer.current) clearInterval(timer.current)
    }
  }, [paused, next, channels.length])

  if (channels.length === 0) return null
  const active = channels[index]
  const isFav = favs.includes(active.id)

  const watch = () => navigate(`#/watch/${encodeURIComponent(active.id)}`)

  const catLabel = (c: ChannelListItem) =>
    c.categories.map((id) => categoryNames[id] ?? id).slice(0, 2).join(" · ")

  return (
    <section
      aria-label="Featured channels"
      className="relative h-[68vh] min-h-[480px] w-full overflow-hidden"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {/* layered backdrops for crossfade */}
      {channels.map((ch, i) => (
        <div
          key={ch.id}
          aria-hidden={i !== index}
          className={cn(
            "absolute inset-0 transition-opacity duration-1000 ease-out",
            i === index ? "opacity-100" : "opacity-0"
          )}
        >
          {ch.logo && (
            <ChannelLogo
              logo={ch.logo}
              name={ch.name}
              className={cn(
                "absolute inset-0 scale-125 opacity-30 blur-3xl",
                i === index && "hero-zoom"
              )}
              fallbackClassName={cn(
                "h-full w-full scale-125 opacity-30 blur-3xl",
                i === index && "hero-zoom"
              )}
            />
          )}
        </div>
      ))}

      {/* gradient scrims */}
      <div className="absolute inset-0 bg-[radial-gradient(60%_80%_at_15%_35%,oklch(0.35_0.12_300/0.35),transparent_70%)]" />
      <div className="absolute inset-0 bg-[radial-gradient(50%_60%_at_85%_20%,oklch(0.4_0.14_330/0.25),transparent_70%)]" />
      <div className="absolute inset-0 bg-gradient-to-t from-background via-background/55 to-background/10" />
      <div className="absolute inset-0 grain" />

      {/* content */}
      <div className="relative mx-auto flex h-full max-w-7xl items-center px-5 md:px-10">
        <div className="max-w-2xl">
          <div key={`meta-${active.id}`} className="rise-in mb-4 flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1.5 rounded-full bg-red-500/15 px-3 py-1 font-mono text-[11px] font-semibold tracking-widest text-red-400">
              <span className="live-dot h-1.5 w-1.5 rounded-full bg-red-500" /> LIVE NOW
            </span>
            <span className="rounded-full glass px-3 py-1 text-xs text-white/85">
              {flagFromCode(active.country)} {countryNames[active.country ?? ""] ?? active.country ?? "International"}
            </span>
            {active.categories.length > 0 && (
              <span className="rounded-full glass px-3 py-1 text-xs text-white/70">{catLabel(active)}</span>
            )}
          </div>

          <h2
            key={`title-${active.id}`}
            className="rise-in rise-in-1 text-4xl font-bold tracking-tight drop-shadow-lg md:text-6xl lg:text-7xl"
          >
            {active.name}
          </h2>

          <div key={`chips-${active.id}`} className="rise-in rise-in-2 mt-4 flex flex-wrap items-center gap-2 text-xs">
            {active.verified === 1 && (
              <span className="flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 font-medium text-amber-300">
                <BadgeCheck className="h-3.5 w-3.5" /> Free-TV Verified
              </span>
            )}
            {active.quality && (
              <span className="rounded-full glass px-2.5 py-1 font-mono text-emerald-300">{active.quality}</span>
            )}
            <span className="flex items-center gap-1 rounded-full glass px-2.5 py-1 text-white/70">
              <SignalHigh className="h-3.5 w-3.5" /> {active.nsrc} source{active.nsrc > 1 ? "s" : ""}
            </span>
          </div>

          <div key={`cta-${active.id}`} className="rise-in rise-in-3 mt-8 flex items-center gap-3">
            <button
              onClick={watch}
              className="group flex items-center gap-2.5 rounded-full bg-gradient-to-r from-[#E5093A] to-[#C20442] px-7 py-3.5 text-sm font-semibold text-white shadow-lg shadow-rose-950/50 transition-all hover:scale-[1.04] hover:shadow-rose-900/50 active:scale-95"
            >
              <Play className="h-4.5 w-4.5 fill-white transition-transform group-hover:scale-110" />
              Watch Live
            </button>
            <button
              onClick={() => {
                toggleFav(active.id)
                if (!isFav) toast.success(`${active.name} saved to favorites`)
              }}
              aria-label={isFav ? "Remove from favorites" : "Add to favorites"}
              className={cn(
                "flex h-12 w-12 items-center justify-center rounded-full glass transition-all hover:scale-105 active:scale-95",
                isFav && "border-rose-400/40 bg-rose-500/15"
              )}
            >
              <Heart className={cn("h-5 w-5", isFav ? "fill-rose-400 text-rose-400" : "text-white/80")} />
            </button>
          </div>
        </div>

        {/* floating logo card (desktop) */}
        <div className="absolute right-10 hidden lg:block" aria-hidden>
          <div className="float-slow w-72 rounded-2xl glass p-8 shadow-2xl shadow-black/50">
            <ChannelLogo
              logo={active.logo}
              name={active.name}
              className="h-32 w-full drop-shadow-[0_8px_30px_rgba(0,0,0,0.6)]"
              fallbackClassName="h-32 w-full rounded-xl"
            />
          </div>
        </div>
      </div>

      {/* prev / next */}
      <button
        aria-label="Previous featured channel"
        onClick={prev}
        className="absolute left-4 top-1/2 z-10 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full glass text-white/80 transition-all hover:scale-105 hover:text-white md:flex"
      >
        <ChevronLeft className="h-5 w-5" />
      </button>
      <button
        aria-label="Next featured channel"
        onClick={next}
        className="absolute right-4 top-1/2 z-10 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full glass text-white/80 transition-all hover:scale-105 hover:text-white md:flex"
      >
        <ChevronRight className="h-5 w-5" />
      </button>

      {/* progress dots */}
      <div className="absolute bottom-8 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2">
        {channels.map((ch, i) => (
          <button
            key={ch.id}
            aria-label={`Go to ${ch.name}`}
            onClick={() => setIndex(i)}
            className={cn(
              "h-1.5 rounded-full transition-all duration-500",
              i === index ? "w-8 bg-gradient-to-r from-[#FF4D6D] to-[#C20442]" : "w-3 bg-white/25 hover:bg-white/45"
            )}
          />
        ))}
      </div>
    </section>
  )
}
