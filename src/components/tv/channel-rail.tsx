"use client"

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { cn } from "@/lib/utils"
import { ChannelCard } from "./channel-card"
import type { ChannelListItem } from "@/lib/types"

interface ChannelRailProps {
  title: string
  subtitle?: ReactNode
  channels: ChannelListItem[] | null
  onSeeAll?: () => void
  countryNameFor?: (c: ChannelListItem) => string | undefined
}

export function ChannelRail({ title, subtitle, channels, onSeeAll, countryNameFor }: ChannelRailProps) {
  const scroller = useRef<HTMLDivElement>(null)
  const [canLeft, setCanLeft] = useState(false)
  const [canRight, setCanRight] = useState(false)

  const updateArrows = useCallback(() => {
    const el = scroller.current
    if (!el) return
    setCanLeft(el.scrollLeft > 8)
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 8)
  }, [])

  useEffect(() => {
    updateArrows()
    const el = scroller.current
    if (!el) return
    el.addEventListener("scroll", updateArrows, { passive: true })
    window.addEventListener("resize", updateArrows)
    return () => {
      el.removeEventListener("scroll", updateArrows)
      window.removeEventListener("resize", updateArrows)
    }
  }, [updateArrows, channels])

  const scrollBy = (dir: 1 | -1) => {
    scroller.current?.scrollBy({ left: dir * 640, behavior: "smooth" })
  }

  return (
    <section className="group/rail relative">
      <div className="mb-3 flex items-end justify-between px-1">
        <div>
          <h2 className="text-lg font-semibold tracking-tight md:text-xl">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
        </div>
        {onSeeAll && (
          <button
            onClick={onSeeAll}
            className="text-xs font-medium text-rose-300/90 transition-colors hover:text-rose-200"
          >
            Explore all →
          </button>
        )}
      </div>

      <div className="relative">
        {/* arrows */}
        <button
          aria-label="Scroll left"
          onClick={() => scrollBy(-1)}
          className={cn(
            "absolute -left-3 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 items-center justify-center",
            "rounded-full glass text-white/90 transition-all duration-200 hover:bg-white/10 hover:scale-105",
            "md:flex",
            (!canLeft || !channels) && "pointer-events-none opacity-0"
          )}
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <button
          aria-label="Scroll right"
          onClick={() => scrollBy(1)}
          className={cn(
            "absolute -right-3 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 items-center justify-center",
            "rounded-full glass text-white/90 transition-all duration-200 hover:bg-white/10 hover:scale-105",
            "md:flex",
            (!canRight || !channels) && "pointer-events-none opacity-0"
          )}
        >
          <ChevronRight className="h-5 w-5" />
        </button>

        <div
          ref={scroller}
          className="no-scrollbar rail-mask flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth px-1 pb-2 md:gap-4"
        >
          {!channels
            ? Array.from({ length: 8 }).map((_, i) => <RailSkeleton key={i} />)
            : channels.map((ch, idx) => (
                <ChannelCard
                  key={ch.id}
                  channel={ch}
                  countryName={countryNameFor?.(ch)}
                  eager={idx < 4}
                  className="w-[200px] flex-none snap-start sm:w-[224px] md:w-[248px]"
                />
              ))}
        </div>
      </div>
    </section>
  )
}

function RailSkeleton() {
  return (
    <div className="w-[200px] flex-none snap-start sm:w-[224px] md:w-[248px]">
      <div className="shimmer aspect-video w-full rounded-xl" />
      <div className="shimmer mt-2 h-4 w-3/4 rounded" />
      <div className="shimmer mt-1.5 h-3 w-1/2 rounded" />
    </div>
  )
}
