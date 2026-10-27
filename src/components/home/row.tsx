"use client"

/**
 * Homepage section rows matching the approved design: red-tick heading,
 * subtitle, "View all" link, arrow controls and a snap-scrolling rail with the
 * design's exact column geometry (6 per view ≥1200px → 5 → 4 → 2.1 on mobile).
 * Also holds the VOD resume card (Continue Watching) and the live-directory
 * card that closes the Live TV row.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { ChevronLeft, ChevronRight, Play } from "lucide-react"
import { cn } from "@/lib/utils"
import { navigate } from "@/lib/router"
import { formatClock } from "@/components/tv/vod-player"
import type { VodProgressEntry } from "@/lib/store"

// ---------- section row ----------

interface HomeRowProps {
  /** DOM id for deep navigation (e.g. Live TV header button scroll target) */
  id?: string
  title: string
  subtitle?: ReactNode
  onViewAll?: () => void
  viewAllHidden?: boolean
  /** landscape = design's 6-across geometry; poster = portrait VOD cards */
  variant?: "landscape" | "poster"
  /** render children as a plain block instead of the snap rail (empty states) */
  block?: boolean
  children: ReactNode
 }

const LANDSCAPE_COLS =
  "auto-cols-[calc((100%-90px)/6)] max-[1200px]:auto-cols-[calc((100%-60px)/5)] max-[1000px]:auto-cols-[calc((100%-42px)/4)] max-[760px]:auto-cols-[calc((100%-12px)/2.1)]"
const POSTER_COLS = "auto-cols-[132px] min-[480px]:auto-cols-[148px] md:auto-cols-[164px] lg:auto-cols-[176px]"

export function HomeRow({
  id,
  title,
  subtitle,
  onViewAll,
  viewAllHidden,
  variant = "landscape",
  block = false,
  children,
}: HomeRowProps) {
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
  }, [updateArrows, children])

  const scrollBy = (dir: 1 | -1) => {
    const el = scroller.current
    if (!el) return
    el.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: "smooth" })
  }

  return (
    <section id={id} className="mb-[38px] scroll-mt-24 max-[1000px]:mb-8 max-[760px]:mb-7" aria-label={title}>
      <div className="mb-[17px] flex items-center justify-between gap-5">
        <div className="min-w-0">
          <h2 className="text-[23px] font-bold leading-[1.2] tracking-[-0.6px] max-[760px]:text-lg">{title}</h2>
          {subtitle && <p className="mt-2 text-xs text-white/55 max-[760px]:max-w-[210px] max-[760px]:text-[10px] max-[760px]:leading-[1.5]">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-2">
          {onViewAll && !viewAllHidden && (
            <button
              onClick={onViewAll}
              className="mr-1.5 flex flex-none items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-[#ef587c] transition-colors hover:text-[#ff7d9b] focus-visible:outline-2 focus-visible:outline-ring max-[760px]:text-[10px]"
            >
              View all <ChevronRight aria-hidden className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            onClick={() => scrollBy(-1)}
            aria-label={`Previous ${title} titles`}
            className={cn(
              "hidden h-[30px] w-[30px] items-center justify-center rounded-full border border-white/12 bg-white/[0.04] text-white/85 transition-all hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-ring md:flex max-[760px]:hidden",
              !canLeft && "pointer-events-none opacity-0"
            )}
          >
            <ChevronLeft className="h-[15px] w-[15px]" />
          </button>
          <button
            onClick={() => scrollBy(1)}
            aria-label={`Next ${title} titles`}
            className={cn(
              "hidden h-[30px] w-[30px] items-center justify-center rounded-full border border-white/12 bg-white/[0.04] text-white/85 transition-all hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-ring md:flex max-[760px]:hidden",
              !canRight && "pointer-events-none opacity-0"
            )}
          >
            <ChevronRight className="h-[15px] w-[15px]" />
          </button>
        </div>
      </div>

      <div
        ref={scroller}
        className={cn(
          !block &&
            "grid grid-flow-col gap-[18px] overflow-x-auto overscroll-x-contain pb-2 pt-0.5 [scroll-snap-type:x_mandatory] max-[1200px]:gap-[15px] max-[1000px]:gap-[14px] max-[760px]:gap-3",
          !block && (variant === "landscape" ? LANDSCAPE_COLS : POSTER_COLS),
          block && "pb-1 pt-0.5",
          "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        )}
      >
        {children}
      </div>
    </section>
  )
}

// ---------- VOD landscape resume card (Continue Watching) ----------

export function ResumeCard({ entry }: { entry: { key: string; entry: VodProgressEntry } }) {
  const e = entry.entry
  const pct = e.dur > 0 ? Math.min(100, (e.pos / e.dur) * 100) : 0
  const minsLeft = Math.max(1, Math.ceil((e.dur - e.pos) / 60))

  return (
    <article className="min-w-0 [scroll-snap-align:start]">
      <button
        onClick={() => navigate(e.href)}
        aria-label={`Resume ${e.title}`}
        className="group relative block aspect-[1.63] w-full overflow-hidden rounded-lg border border-white/20 bg-[#171a22] text-left transition-colors focus-visible:outline-2 focus-visible:outline-ring hover:border-white/40"
      >
        {e.logo ? (
          <img
            src={e.logo}
            alt=""
            loading="lazy"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover object-[center_24%] transition-transform duration-300 group-hover:scale-[1.04]"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-[#1d2230] to-[#12141c]">
            <span className="px-3 text-center text-xs font-semibold text-white/80">{e.title}</span>
          </div>
        )}
        <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-[#090b11f5] via-transparent to-transparent" />
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="flex h-11 w-11 scale-90 items-center justify-center rounded-full bg-white/95 text-black shadow-lg transition-transform duration-200 group-hover:scale-100">
            <Play className="ml-0.5 h-5 w-5 fill-black" />
          </span>
        </span>
        <span className="absolute inset-x-2 bottom-2 block h-1 overflow-hidden rounded-full bg-white/25">
          <span
            className="block h-full rounded-full bg-gradient-to-r from-[#FF4D6D] to-[#C20442]"
            style={{ width: `${pct}%` }}
          />
        </span>
      </button>
      <div className="relative pt-2">
        <h3 className="truncate pr-6 text-xs font-semibold text-white/95" title={e.title}>
          {e.title}
        </h3>
        <p className="mt-0.5 text-[10px] text-white/55">
          {formatClock(e.pos)} · {minsLeft} min left
        </p>
      </div>
    </article>
  )
}

// ---------- live channel directory card (closes the Live TV row) ----------

export function DirectoryCard() {
  return (
    <article className="min-w-0 [scroll-snap-align:start]">
      <button
        onClick={() => navigate("#/browse")}
        aria-label="Open the live channel directory"
        className="group relative block aspect-[2/3] w-full overflow-hidden rounded-lg border border-white/20 bg-[#090b10] text-left transition-colors focus-visible:outline-2 focus-visible:outline-ring hover:border-white/40"
      >
        <img
          src="/brand/icon-512.png"
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute inset-0 h-full w-full object-contain p-10 transition-transform duration-300 group-hover:scale-[1.06]"
        />
        <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-[#090b11f5] via-transparent to-transparent" />
        <span className="absolute inset-x-2.5 bottom-3 text-center text-xs font-bold text-white">
          Live channel directory
          <small className="mt-1.5 block text-[9px] font-normal text-white/70">
            News · Sports · Music · Kids
          </small>
        </span>
      </button>
    </article>
  )
}

// ---------- honest empty state (Continue Watching) ----------

export function ContinueEmptyState() {
  return (
    <div className="flex flex-wrap items-center gap-5 rounded-lg border border-white/15 bg-gradient-to-r from-[#161923] to-[#11121a] p-6 max-[760px]:gap-3 max-[760px]:p-5">
      <span
        aria-hidden
        className="flex h-[50px] w-[50px] flex-none items-center justify-center rounded-full border border-[#f0093a35] bg-[#f0093a12] text-[#ff6990]"
      >
        <Play className="ml-0.5 h-5 w-5 fill-[#ff6990]" />
      </span>
      <div className="min-w-0 flex-1">
        <strong className="block text-sm font-bold text-white">A story worth coming back to.</strong>
        <p className="mt-1.5 text-xs leading-[1.7] text-white/60">
          Your unfinished movies and episodes will appear here once you start watching.
        </p>
      </div>
      <button
        onClick={() => navigate("#/movies")}
        className="inline-flex min-h-12 flex-none items-center gap-2 rounded-[7px] border border-white/20 bg-white/12 px-[23px] py-3 text-xs font-bold text-white transition-all hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-ring max-[760px]:min-h-[38px] max-[760px]:px-4 max-[760px]:py-2"
      >
        Explore movies <ChevronRight aria-hidden className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}
