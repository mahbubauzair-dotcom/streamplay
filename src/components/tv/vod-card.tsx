"use client"

import { useMemo, useState } from "react"
import { Play } from "lucide-react"
import { formatClock } from "@/components/tv/vod-player"
import { navigate } from "@/lib/router"
import { vodContinueList, useStreamPlay } from "@/lib/store"
import { cn } from "@/lib/utils"
import { initials, nameGradient } from "@/lib/visuals"

// ---------- poster image with graceful fallback ----------

export function PosterImage({
  logo,
  name,
  className,
}: {
  logo?: string
  name: string
  className?: string
}) {
  const [failed, setFailed] = useState(false)
  const showFallback = !logo || failed
  if (showFallback) {
    return (
      <div
        className={cn("flex items-center justify-center p-3 text-center", className)}
        style={{ backgroundImage: nameGradient(name) }}
      >
        <span className="line-clamp-3 text-xs font-semibold leading-snug text-white/95 drop-shadow-sm">
          {initials(name) === "TV" ? name : initials(name)}
        </span>
      </div>
    )
  }
  return (
    <img
      src={logo}
      alt={name}
      loading="lazy"
      onError={() => setFailed(true)}
      className={cn("object-cover", className)}
    />
  )
}

// ---------- poster card (movies + series grids) ----------

export function PosterCard({
  href,
  logo,
  name,
  meta,
  badge,
  progressPct,
}: {
  href: string
  logo?: string
  name: string
  meta?: string
  badge?: string
  progressPct?: number
}) {
  return (
    <a
      href={href}
      onClick={(e) => {
        e.preventDefault()
        navigate(href)
      }}
      className="group/poster block focus-visible:outline-2 focus-visible:outline-ring"
      aria-label={name}
    >
      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl border border-white/8 bg-white/5 shadow-md shadow-black/30 transition-all duration-300 group-hover/poster:-translate-y-1 group-hover/poster:border-white/20 group-hover/poster:shadow-xl group-hover/poster:shadow-black/50">
        <PosterImage
          logo={logo}
          name={name}
          className="absolute inset-0 h-full w-full transition-transform duration-500 group-hover/poster:scale-[1.04]"
        />
        {/* hover play affordance */}
        <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-t from-black/80 via-black/10 to-transparent opacity-0 transition-opacity duration-300 group-hover/poster:opacity-100">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/95 text-black shadow-lg">
            <Play className="ml-0.5 h-4.5 w-4.5 fill-black" />
          </span>
        </div>
        {badge && (
          <span className="absolute left-1.5 top-1.5 rounded-md bg-black/65 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-white/90 backdrop-blur-sm">
            {badge}
          </span>
        )}
        {progressPct != null && progressPct > 1 && (
          <div className="absolute inset-x-1.5 bottom-1.5 h-1 overflow-hidden rounded-full bg-white/25">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#FF4D6D] to-[#C20442]"
              style={{ width: `${Math.min(100, progressPct)}%` }}
            />
          </div>
        )}
      </div>
      <p className="mt-1.5 truncate text-xs font-medium text-foreground/90" title={name}>
        {name}
      </p>
      {meta && <p className="truncate font-mono text-[10px] text-muted-foreground">{meta}</p>}
    </a>
  )
}

// ---------- continue watching rail ----------

export function VodContinueRail() {
  const hydrated = useStreamPlay((s) => s.hydrated)
  const progressMap = useStreamPlay((s) => s.vodProgress)

  const entries = useMemo(() => {
    if (!hydrated) return []
    return Object.entries(progressMap)
      .filter(([, e]) => e.pos > 30 && e.dur > 0 && e.pos / e.dur < 0.96)
      .sort((a, b) => b[1].ts - a[1].ts)
      .slice(0, 14)
  }, [hydrated, progressMap])

  if (!hydrated || entries.length === 0) return null

  return (
    <section aria-label="Continue watching" className="rise-in">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="text-lg font-bold tracking-tight">Continue watching</h2>
        <span className="font-mono text-[10px] tracking-wider text-muted-foreground">PICK UP WHERE YOU LEFT OFF</span>
      </div>
      <div className="elegant-scroll -mx-1 flex gap-3 overflow-x-auto px-1 pb-2">
        {entries.map(([key, e]) => (
          <div key={key} className="w-[110px] flex-none sm:w-[124px]">
            <PosterCard
              href={e.href}
              logo={e.logo}
              name={e.title}
              meta={`${formatClock(e.pos)} · ${Math.round((e.pos / e.dur) * 100)}%`}
              progressPct={(e.pos / e.dur) * 100}
            />
          </div>
        ))}
      </div>
    </section>
  )
}
