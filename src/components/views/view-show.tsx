"use client"

import { useEffect, useMemo, useState } from "react"
import { ArrowLeft, CalendarDays, Link2, ListVideo, MonitorPlay, Play } from "lucide-react"
import { toast } from "sonner"
import { VodPlayer, formatClock } from "@/components/tv/vod-player"
import { PosterImage } from "@/components/tv/vod-card"
import { episodeLabel, fetchVodSeriesDetail, vodStreamUrl } from "@/lib/vod"
import { navigate } from "@/lib/router"
import { useStreamPlay } from "@/lib/store"
import { cn } from "@/lib/utils"
import type { VodEpisode, VodSeriesDetail } from "@/lib/vod"

export function ViewShow({ id, play }: { id: string; play: string }) {
  const [data, setData] = useState<{ for: string; detail?: VodSeriesDetail; missing?: boolean } | null>(null)

  const setVodProgress = useStreamPlay((s) => s.setVodProgress)
  const removeVodProgress = useStreamPlay((s) => s.removeVodProgress)
  const vodProgress = useStreamPlay((s) => s.vodProgress)

  useEffect(() => {
    const ac = new AbortController()
    fetchVodSeriesDetail(id, ac.signal)
      .then((detail) => setData({ for: id, detail }))
      .catch((err) => {
        if (err.name !== "AbortError") setData({ for: id, missing: true })
      })
    return () => ac.abort()
  }, [id])

  const detail = data?.for === id ? (data.detail ?? null) : null
  const notFound = data?.for === id ? Boolean(data.missing) : false

  const episodes: VodEpisode[] = detail?.episodes ?? []

  const current = useMemo(
    () => (play ? episodes.find((e) => String(e.id) === play) ?? null : null),
    [episodes, play]
  )
  const nextEp = useMemo(() => {
    if (!current) return null
    const idx = episodes.findIndex((e) => e.id === current.id)
    return idx >= 0 && idx + 1 < episodes.length ? episodes[idx + 1] : null
  }, [episodes, current])

  // season selection: episode being played → its season, else first available
  const firstSeason = detail?.seasons.length ? detail.seasons[0].season : 0
  const [selectedSeason, setSelectedSeason] = useState<number | null>(null)
  useEffect(() => {
    if (!detail) return
    setSelectedSeason((prev) => {
      if (prev != null) return prev
      if (current) return current.season
      return firstSeason
    })
  }, [detail, current, firstSeason])

  const seasonEpisodes = useMemo(
    () => (selectedSeason == null ? [] : episodes.filter((e) => e.season === selectedSeason)),
    [episodes, selectedSeason]
  )

  const progressKeyFor = (epId: number) => `s${id}e${epId}`
  const savedEntry = current ? vodProgress[progressKeyFor(current.id)] : undefined
  const startAt =
    savedEntry && savedEntry.dur > 0 && savedEntry.pos / savedEntry.dur < 0.96 ? savedEntry.pos : 0

  const goEpisode = (ep: VodEpisode) => navigate(`#/show/${id}?play=${ep.id}`)

  const goNext = () => {
    if (!current) return
    removeVodProgress(progressKeyFor(current.id))
    if (nextEp) goEpisode(nextEp)
  }

  // smart "start watching" target: latest in-progress episode, else first episode
  const resumeTarget = useMemo(() => {
    if (!detail) return null
    const withProgress = episodes
      .filter((e) => {
        const p = vodProgress[progressKeyFor(e.id)]
        return p && p.dur > 0 && p.pos / p.dur < 0.96
      })
      .sort((a, b) => {
        const pa = vodProgress[progressKeyFor(a.id)]
        const pb = vodProgress[progressKeyFor(b.id)]
        return pb.ts - pa.ts
      })
    if (withProgress.length) return withProgress[0]
    // first regular episode (prefer S1 E1 over dated specials)
    const regular = episodes.find((e) => e.season > 0 && e.episode != null)
    return regular ?? episodes[0] ?? null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail, episodes, vodProgress])

  const share = async () => {
    const url = `${location.origin}${location.pathname}#/show/${encodeURIComponent(id)}${
      current ? `?play=${current.id}` : ""
    }`
    try {
      await navigator.clipboard.writeText(url)
      toast.success("Series link copied to clipboard")
    } catch {
      toast.error("Could not copy link")
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 pb-14 pt-24 md:px-8">
      <button
        onClick={() => history.back()}
        className="mb-1 flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Back
      </button>

      {notFound && (
        <div className="flex flex-col items-center gap-4 rounded-2xl glass py-28 text-center">
          <MonitorPlay className="h-10 w-10 text-muted-foreground/50" />
          <div>
            <p className="text-xl font-semibold">Series not found</p>
            <p className="mt-1 text-sm text-muted-foreground">This show may have left the library.</p>
          </div>
          <button
            onClick={() => navigate("#/series")}
            className="rounded-full bg-gradient-to-r from-[#E5093A] to-[#C20442] px-6 py-2.5 text-sm font-semibold text-white transition-transform hover:scale-105"
          >
            Browse all series
          </button>
        </div>
      )}

      {!detail && !notFound && (
        <div className="w-full">
          <div className="shimmer aspect-video w-full rounded-2xl" />
          <div className="shimmer mt-5 h-7 w-72 rounded-lg" />
          <div className="shimmer mt-3 h-4 w-48 rounded" />
        </div>
      )}

      {detail && (
        <div className="rise-in space-y-6">
          {/* player (only when an episode is selected) */}
          {current ? (
            <VodPlayer
              key={current.id}
              src={vodStreamUrl("ep", current.id)}
              poster={detail.series.logo || undefined}
              title={`${detail.series.name} — ${episodeLabel(current)}`}
              subtitle={current.label ?? undefined}
              startAt={startAt}
              onProgress={(pos, dur) =>
                setVodProgress(progressKeyFor(current.id), {
                  pos,
                  dur,
                  ts: Date.now(),
                  title: detail.series.name,
                  sub: episodeLabel(current),
                  logo: detail.series.logo,
                  kind: "episode",
                  href: `#/show/${id}?play=${current.id}`,
                })
              }
              onEnded={goNext}
              onNext={nextEp ? () => goNext() : undefined}
              nextLabel={nextEp ? `NEXT · ${episodeLabel(nextEp)}` : undefined}
            />
          ) : (
            /* poster hero when browsing episodes */
            <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-white/10 bg-black shadow-[0_30px_80px_-20px_rgba(0,0,0,0.8)]">
              <PosterImage
                logo={detail.series.logo}
                name={detail.series.name}
                className="absolute inset-0 h-full w-full opacity-45"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-4 p-5 md:p-7">
                <div className="min-w-0">
                  <h1 className="text-2xl font-bold tracking-tight text-white md:text-3xl">
                    {detail.series.name}
                  </h1>
                  <p className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[11px] text-white/75">
                    {detail.series.year && <span>{detail.series.year}</span>}
                    {detail.series.year && <span className="text-white/30">·</span>}
                    <span>{detail.series.eps} episodes</span>
                    <span className="text-white/30">·</span>
                    <span>{detail.seasons.length} season{detail.seasons.length === 1 ? "" : "s"}</span>
                    {detail.series.langs && (
                      <>
                        <span className="text-white/30">·</span>
                        <span>{detail.series.langs.split(",").join(" / ")}</span>
                      </>
                    )}
                  </p>
                </div>
                {resumeTarget && (
                  <button
                    onClick={() => goEpisode(resumeTarget)}
                    className="flex flex-none items-center gap-2 rounded-full bg-gradient-to-r from-[#E5093A] to-[#C20442] px-6 py-3 text-sm font-semibold text-white shadow-lg transition-transform hover:scale-105"
                  >
                    <Play className="h-4 w-4 fill-white" />
                    {vodProgress[progressKeyFor(resumeTarget.id)]
                      ? `Resume ${episodeLabel(resumeTarget)}`
                      : `Play ${episodeLabel(resumeTarget)}`}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* info row */}
          <div className="flex flex-wrap items-center gap-3 rounded-2xl glass px-5 py-4">
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-lg font-bold tracking-tight">{detail.series.name}</h2>
              <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                {detail.series.eps} episodes · {detail.series.eps > 0 ? `${detail.seasons.length} seasons` : "episodes dated"}
                {detail.series.year ? ` · since ${detail.series.year}` : ""}
              </p>
            </div>
            {current && nextEp && (
              <button
                onClick={goNext}
                className="rounded-full glass px-4 py-2 text-xs font-medium text-white/90 transition-all hover:bg-white/10 hover:text-white"
              >
                Next: {episodeLabel(nextEp)}
              </button>
            )}
            <button
              onClick={share}
              aria-label="Copy series link"
              className="flex h-9 w-9 items-center justify-center rounded-full glass text-white/85 transition-all hover:scale-105 hover:text-white"
            >
              <Link2 className="h-4 w-4" />
            </button>
          </div>

          {/* season selector */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <ListVideo className="h-5 w-5 text-rose-400" />
              <h2 className="text-lg font-bold tracking-tight">Episodes</h2>
            </div>
            <div className="elegant-scroll flex gap-2 overflow-x-auto pb-1">
              {detail.seasons.map((s) => (
                <button
                  key={s.season}
                  onClick={() => setSelectedSeason(s.season)}
                  className={cn(
                    "flex-none rounded-full px-4 py-2 text-xs font-semibold transition-all",
                    selectedSeason === s.season
                      ? "bg-gradient-to-r from-[#E5093A] to-[#C20442] text-white shadow-md"
                      : "glass text-white/70 hover:text-white"
                  )}
                >
                  {s.season === 0 ? "Episodes" : `Season ${s.season}`}
                  <span className="ml-1.5 font-mono text-[10px] opacity-75">{s.eps}</span>
                </button>
              ))}
            </div>

            {/* episode list */}
            <div className="overflow-hidden rounded-2xl border border-white/10">
              {seasonEpisodes.map((ep, i) => {
                const isCurrent = current?.id === ep.id
                const p = vodProgress[progressKeyFor(ep.id)]
                const pct = p && p.dur > 0 ? Math.min(100, (p.pos / p.dur) * 100) : 0
                const finished = pct >= 96
                return (
                  <button
                    key={ep.id}
                    onClick={() => goEpisode(ep)}
                    className={cn(
                      "group/ep relative flex w-full items-center gap-3 px-4 py-3 text-left transition-colors",
                      i % 2 === 1 && "bg-white/[0.02]",
                      isCurrent ? "bg-rose-500/15" : "hover:bg-white/[0.06]"
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-9 w-9 flex-none items-center justify-center rounded-full font-mono text-xs",
                        isCurrent
                          ? "bg-rose-500 text-white"
                          : "bg-white/8 text-white/70 group-hover/ep:bg-white/15 group-hover/ep:text-white"
                      )}
                    >
                      {ep.episode != null ? ep.episode : i + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className={cn("truncate text-sm", isCurrent ? "font-semibold text-rose-200" : "text-foreground/90")}>
                          {ep.label ? ep.label : episodeLabel(ep)}
                        </span>
                        {ep.lang && (
                          <span className="rounded bg-white/8 px-1.5 py-0.5 font-mono text-[9px] uppercase text-white/60">
                            {ep.lang}
                          </span>
                        )}
                        {p && !finished && pct > 1 && (
                          <span className="font-mono text-[9px] text-rose-300">
                            {Math.round(pct)}% · {formatClock(p.pos)}
                          </span>
                        )}
                        {finished && (
                          <span className="font-mono text-[9px] text-emerald-400">WATCHED</span>
                        )}
                      </span>
                      {ep.label && ep.episode != null && (
                        <span className="mt-0.5 block truncate font-mono text-[10px] text-muted-foreground">
                          {episodeLabel(ep)}
                        </span>
                      )}
                    </span>
                    <span className="flex-none font-mono text-[10px] uppercase text-white/40">
                      {ep.ext}
                    </span>
                    {pct > 1 && pct < 96 && (
                      <span className="absolute inset-x-0 bottom-0 h-0.5 bg-white/10">
                        <span
                          className="block h-full bg-gradient-to-r from-[#FF4D6D] to-[#C20442]"
                          style={{ width: `${pct}%` }}
                        />
                      </span>
                    )}
                  </button>
                )
              })}
              {seasonEpisodes.length === 0 && (
                <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
                  <CalendarDays className="h-4 w-4" /> No episodes listed for this season.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
