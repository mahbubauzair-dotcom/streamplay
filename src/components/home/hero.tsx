"use client"

/**
 * StreamPlay spotlight hero — React implementation of the approved design
 * (StreamPlay-Final.html). Seven slides (six approved + owner-added live channel),
 * crossfade, thumbnail strip, prev/pause/
 * next controls, keyboard arrows, touch swipe, hover/focus/hidden/dialog pause
 * and prefers-reduced-motion support.
 *
 * Slide metadata is editorial; destinations are verified production routes
 * (see src/lib/hero-slides.ts). No slide claims a live match or implies
 * playback without a verified source.
 */
import { useCallback, useEffect, useRef, useState } from "react"
import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play } from "lucide-react"
import { cn } from "@/lib/utils"
import { navigate } from "@/lib/router"
import { useStreamPlay } from "@/lib/store"
import { useInfoDialog } from "@/components/tv/info-dialogs"
import { HERO_SLIDES } from "@/lib/hero-slides"

const ROTATE_MS = 7000
const N = HERO_SLIDES.length

export function SpotlightHero() {
  const [index, setIndex] = useState(0)
  const [userPaused, setUserPaused] = useState(false)
  const [hoverPaused, setHoverPaused] = useState(false)
  const [focusPaused, setFocusPaused] = useState(false)
  const [hidden, setHidden] = useState(false)
  const searchOpen = useStreamPlay((s) => s.searchOpen)
  const infoOpen = useInfoDialog((s) => s.key !== null)
  const thumbsRef = useRef<HTMLDivElement>(null)
  const touchStart = useRef<{ x: number; y: number } | null>(null)

  // reduced motion: default to paused; follow live changes
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)")
    const apply = () => {
      if (mq.matches) setUserPaused(true)
    }
    apply()
    mq.addEventListener("change", apply)
    return () => mq.removeEventListener("change", apply)
  }, [])

  useEffect(() => {
    const onVis = () => setHidden(document.hidden)
    document.addEventListener("visibilitychange", onVis)
    return () => document.removeEventListener("visibilitychange", onVis)
  }, [])

  const showSlide = useCallback((next: number, manual = false) => {
    setIndex(((next % N) + N) % N)
    if (manual && thumbsRef.current) {
      const strip = thumbsRef.current
      const thumb = strip.children[(((next % N) + N) % N)] as HTMLElement | undefined
      if (thumb) {
        const left = thumb.offsetLeft - strip.offsetLeft
        if (left < strip.scrollLeft || left + thumb.offsetWidth > strip.scrollLeft + strip.clientWidth) {
          strip.scrollTo({ left, behavior: "smooth" })
        }
      }
    }
  }, [])

  // auto-rotation — paused on hover, focus, hidden tab, open dialogs or user pause
  const paused = userPaused || hoverPaused || focusPaused || hidden || searchOpen || infoOpen
  useEffect(() => {
    if (paused) return
    const t = setTimeout(() => showSlide(index + 1), ROTATE_MS)
    return () => clearTimeout(t)
  }, [paused, index, showSlide])

  // keyboard navigation on the carousel region
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return
    e.preventDefault()
    showSlide(index + (e.key === "ArrowRight" ? 1 : -1), true)
  }

  // touch swipe
  const onTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1) touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
  }
  const onTouchEnd = (e: React.TouchEvent) => {
    const start = touchStart.current
    touchStart.current = null
    if (!start) return
    const dx = e.changedTouches[0].clientX - start.x
    const dy = e.changedTouches[0].clientY - start.y
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      showSlide(index + (dx < 0 ? 1 : -1), true)
    }
  }

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Featured titles"
      tabIndex={0}
      onKeyDown={onKeyDown}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      onPointerEnter={(e) => e.pointerType === "mouse" && setHoverPaused(true)}
      onMouseLeave={() => setHoverPaused(false)}
      onFocus={() => setFocusPaused(true)}
      onBlur={(e) => {
        const el = e.currentTarget
        window.setTimeout(() => setFocusPaused(el.contains(document.activeElement)), 0)
      }}
      className="relative h-[min(735px,calc(100svh-64px))] min-h-[610px] w-full overflow-hidden bg-background
        max-[1000px]:h-[675px] max-[760px]:h-[750px] max-[760px]:min-h-0 max-[380px]:h-[775px]
        focus-visible:outline-2 focus-visible:outline-ring"
    >
      <div className="absolute inset-0">
        {HERO_SLIDES.map((s, i) => {
          const active = i === index
          return (
            <article
              key={s.id}
              aria-roledescription="slide"
              aria-label={`${i + 1} of ${N}: ${s.title}${s.subtitle ? ` — ${s.subtitle}` : ""}`}
              aria-hidden={!active}
              inert={!active}
              className={cn(
                "absolute inset-0 transition-[opacity,visibility] duration-700 ease-out",
                active ? "visible opacity-100" : "pointer-events-none invisible opacity-0"
              )}
            >
              {/* hero artwork */}
              <img
                src={s.hero}
                alt=""
                loading={i === 0 ? "eager" : "lazy"}
                fetchPriority={i === 0 ? "high" : undefined}
                decoding="async"
                className={cn(
                  "absolute right-0 top-0 h-full object-cover",
                  s.portrait ? "w-[57%] opacity-80" : "w-[77%]",
                  s.heroPos?.desktop ?? (s.portrait ? "object-[center_23%]" : "object-[center_35%]"),
                  "max-[760px]:left-0 max-[760px]:h-[64%] max-[760px]:w-full",
                  s.heroPos?.mobile ?? "max-[760px]:object-[center_20%]"
                )}
              />
              {/* readability shades — desktop horizontal / mobile vertical */}
              <div aria-hidden className="absolute inset-0">
                <div
                  className={cn("absolute inset-0 max-[760px]:hidden", s.portrait && "opacity-80")}
                  style={{
                    background:
                      "linear-gradient(90deg, oklch(0.17 0.02 262) 4%, oklch(0.17 0.02 262 / 0.91) 25%, oklch(0.17 0.02 262 / 0.55) 49%, oklch(0.17 0.02 262 / 0.02) 85%), linear-gradient(0deg, oklch(0.17 0.02 262) 0%, transparent 34%, oklch(0.17 0.02 262 / 0.13) 85%)",
                  }}
                />
                <div
                  aria-hidden
                  className="absolute inset-0 hidden max-[760px]:block"
                  style={{
                    background:
                      "linear-gradient(0deg, oklch(0.17 0.02 262) 16%, oklch(0.17 0.02 262 / 0.91) 37%, oklch(0.17 0.02 262 / 0.6) 65%, oklch(0.17 0.02 262 / 0.21) 100%), linear-gradient(90deg, oklch(0.17 0.02 262 / 0.33), transparent)",
                  }}
                />
              </div>

              {/* copy */}
              <div className="relative z-[2] mx-auto w-full max-w-[1360px] px-5 pt-[100px] md:px-12 max-[1200px]:pt-[76px] max-[760px]:pt-[240px] max-[380px]:pt-[235px]">
                <div className="max-w-[570px] max-[1200px]:max-w-[520px] max-[1000px]:max-w-[490px] max-[760px]:max-w-full">
                  <div className="rise-in mb-[25px] flex items-center gap-[9px] text-[10px] font-bold uppercase tracking-[2.7px] text-white/75 max-[760px]:mb-[15px] max-[760px]:text-[9px]">
                    <span aria-hidden className="h-0.5 w-5 bg-[#f0093a]" />
                    StreamPlay picks
                  </div>
                  <span
                    className={cn(
                      "inline-flex items-center gap-[7px] rounded-[5px] border px-2.5 py-[7px] text-[10px] font-extrabold uppercase tracking-[1.25px]",
                      "border-[#f12c5138] bg-[#ee0a3b1f] text-[#ff567a]"
                    )}
                  >
                    {s.tag}
                  </span>
                  {/* slide title — h2: the page's single h1 lives in the intro below the hero */}
                  <h2 className="rise-in rise-in-1 my-[18px] text-[clamp(42px,4.9vw,70px)] font-[850] leading-[1.06] tracking-[-2.7px] max-[760px]:my-[14px] max-[760px]:max-w-[450px] max-[760px]:text-[43px] max-[760px]:tracking-[-1.7px] max-[380px]:text-[37px]">
                    {s.title}
                  </h2>
                  {s.subtitle && (
                    <div className="mb-4 text-[18px] font-medium text-white/85 max-[760px]:mb-3 max-[760px]:text-[15px]">
                      {s.subtitle}
                    </div>
                  )}
                  <div className="flex items-center gap-[11px] text-[13px] text-white/70 max-[760px]:gap-2 max-[760px]:text-[11px]">
                    <span>{s.genre}</span>
                    <span aria-hidden className="text-white/35">
                      •
                    </span>
                    <span>{s.language}</span>
                  </div>
                  <p className="mb-[26px] mt-5 max-w-[475px] text-[15px] leading-[1.8] text-white/65 max-[760px]:mb-5 max-[760px]:mt-4 max-[760px]:max-w-[440px] max-[760px]:text-[13px] max-[760px]:leading-[1.7]">
                    {s.description}
                  </p>
                  <div className="rise-in rise-in-3 flex flex-wrap items-center gap-3">
                    <button
                      onClick={() => navigate(s.cta.href)}
                      className="inline-flex min-h-12 items-center justify-center gap-2.5 rounded-[7px] bg-[#f0093a] px-[23px] py-[13px] text-[13px] font-bold text-white shadow-[0_6px_25px_#ee083722] transition-all hover:-translate-y-px hover:bg-[#d30734] focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      {s.cta.kind === "watch" ? (
                        <Play className="h-4 w-4 fill-white" />
                      ) : (
                        <ArrowRight className="h-4 w-4" />
                      )}
                      {s.cta.label}
                    </button>
                    <button
                      onClick={() => navigate("#/browse")}
                      className="inline-flex min-h-12 items-center justify-center gap-2.5 rounded-[7px] border border-white/25 bg-white/12 px-[23px] py-[13px] text-[13px] font-bold text-white transition-all hover:-translate-y-px hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      Browse live TV
                    </button>
                  </div>
                </div>
              </div>
            </article>
          )
        })}
      </div>

      {/* bottom controls + thumbnails */}
      <div className="absolute inset-x-0 bottom-[27px] z-[5] max-[760px]:bottom-4">
        <div className="mx-auto w-full max-w-[1360px] px-5 md:px-12">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-3 text-[10px] font-semibold tracking-[2px] text-white/60">
              THE SPOTLIGHT
              <span className="tracking-[1px] text-white" aria-live="polite">
                {String(index + 1).padStart(2, "0")} / {String(N).padStart(2, "0")}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => showSlide(index - 1, true)}
                aria-label="Previous featured title"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/12 bg-white/[0.04] text-white/85 transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-ring"
              >
                <ChevronLeft className="h-[15px] w-[15px]" />
              </button>
              <button
                onClick={() => setUserPaused((p) => !p)}
                aria-label={userPaused ? "Start automatic slides" : "Pause automatic slides"}
                aria-pressed={userPaused}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/12 bg-white/[0.04] text-white/85 transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-ring"
              >
                {userPaused ? <Play className="h-[15px] w-[15px] fill-white/85" /> : <Pause className="h-[15px] w-[15px]" />}
              </button>
              <button
                onClick={() => showSlide(index + 1, true)}
                aria-label="Next featured title"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/12 bg-white/[0.04] text-white/85 transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-ring"
              >
                <ChevronRight className="h-[15px] w-[15px]" />
              </button>
            </div>
          </div>

          <div
            ref={thumbsRef}
            role="group"
            aria-label="Choose a featured title"
            className="grid grid-cols-7 gap-2.5 max-[1000px]:flex max-[1000px]:gap-2 max-[1000px]:overflow-x-auto max-[1000px]:pb-1 max-[1000px]:[scrollbar-width:none] max-[1000px]:[&::-webkit-scrollbar]:hidden"
          >
            {HERO_SLIDES.map((s, i) => {
              const active = i === index
              return (
                <button
                  key={s.id}
                  onClick={() => showSlide(i, true)}
                  aria-label={`Show ${s.title}${s.subtitle ? ` — ${s.subtitle}` : ""}`}
                  aria-pressed={active}
                  className={cn(
                    "relative flex min-w-0 items-center gap-3 overflow-hidden rounded-[7px] border p-2 text-left transition-colors max-[1000px]:w-[155px] max-[1000px]:flex-none max-[380px]:w-[145px]",
                    active
                      ? "border-[#f0093a] bg-[#241720]"
                      : "border-white/15 bg-[#15171dd9] hover:border-white/45 hover:bg-white/10"
                  )}
                >
                  <img
                    src={s.thumb}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="h-[55px] w-11 flex-none rounded-[3px] object-cover max-[1200px]:h-[45px] max-[1200px]:w-8 max-[1000px]:h-12 max-[1000px]:w-[38px]"
                  />
                  <span className="min-w-0">
                    <strong className="block truncate text-[11px] font-bold leading-[1.3] text-white">
                      {s.short}
                    </strong>
                    <small className="mt-[5px] block truncate text-[9px] text-white/55">
                      {s.subtitle ?? s.genre.split("·")[0].trim()}
                    </small>
                  </span>
                  <span
                    aria-hidden
                    className={cn(
                      "absolute right-2 top-1.5 text-[8px] font-bold",
                      active ? "text-[#ff547c]" : "text-white/40"
                    )}
                  >
                    0{i + 1}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </section>
  )
}
