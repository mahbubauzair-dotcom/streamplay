"use client"

import { useEffect, useMemo, useState } from "react"
import { ArrowLeft, Calendar, Film, Languages, Link2, Tag } from "lucide-react"
import { toast } from "sonner"
import { VodPlayer } from "@/components/tv/vod-player"
import { PosterCard, PosterImage } from "@/components/tv/vod-card"
import { fetchVodMovie, fetchVodMovies, vodStreamUrl } from "@/lib/vod"
import { navigate } from "@/lib/router"
import { useStreamPlay } from "@/lib/store"
import type { VodMovie } from "@/lib/vod"

export function ViewMovie({ id }: { id: string }) {
  const [data, setData] = useState<{ for: string; movie?: VodMovie; missing?: boolean } | null>(null)
  const [similar, setSimilar] = useState<VodMovie[] | null>(null)

  const setVodProgress = useStreamPlay((s) => s.setVodProgress)
  const removeVodProgress = useStreamPlay((s) => s.removeVodProgress)
  const vodProgress = useStreamPlay((s) => s.vodProgress)

  useEffect(() => {
    const ac = new AbortController()
    fetchVodMovie(id, ac.signal)
      .then((movie) => setData({ for: id, movie }))
      .catch((err) => {
        if (err.name !== "AbortError") setData({ for: id, missing: true })
      })
    return () => ac.abort()
  }, [id])

  const movie = data?.for === id ? (data.movie ?? null) : null
  const notFound = data?.for === id ? Boolean(data.missing) : false

  // "More in this collection" — same category, freshest first
  useEffect(() => {
    if (!movie?.cat) return
    const ac = new AbortController()
    fetchVodMovies({ cat: movie.cat, sort: "newest", limit: 14, signal: ac.signal })
      .then((page) => setSimilar(page.items.filter((m) => m.id !== movie.id).slice(0, 12)))
      .catch(() => {})
    return () => ac.abort()
  }, [movie])

  const progressKey = `m${id}`
  const saved = vodProgress[progressKey]
  const startAt = saved && saved.dur > 0 && saved.pos / saved.dur < 0.96 ? saved.pos : 0

  const share = async () => {
    const url = `${location.origin}${location.pathname}#/movie/${encodeURIComponent(id)}`
    try {
      await navigator.clipboard.writeText(url)
      toast.success("Movie link copied to clipboard")
    } catch {
      toast.error("Could not copy link")
    }
  }

  const metaLine = useMemo(
    () => [movie?.year, movie?.lang, movie?.ext.toUpperCase()].filter(Boolean).join(" · "),
    [movie]
  )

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
          <Film className="h-10 w-10 text-muted-foreground/50" />
          <div>
            <p className="text-xl font-semibold">Movie not found</p>
            <p className="mt-1 text-sm text-muted-foreground">This title may have left the library.</p>
          </div>
          <button
            onClick={() => navigate("#/movies")}
            className="rounded-full bg-gradient-to-r from-[#E5093A] to-[#C20442] px-6 py-2.5 text-sm font-semibold text-white transition-transform hover:scale-105"
          >
            Browse all movies
          </button>
        </div>
      )}

      {!movie && !notFound && (
        <div className="w-full">
          <div className="shimmer aspect-video w-full rounded-2xl" />
          <div className="shimmer mt-5 h-7 w-72 rounded-lg" />
          <div className="shimmer mt-3 h-4 w-48 rounded" />
        </div>
      )}

      {movie && (
        <div className="rise-in space-y-6">
          <VodPlayer
            key={movie.id}
            src={vodStreamUrl("movie", movie.id)}
            poster={movie.logo || undefined}
            title={movie.name}
            subtitle={metaLine}
            startAt={startAt}
            onProgress={(pos, dur) =>
              setVodProgress(progressKey, {
                pos,
                dur,
                ts: Date.now(),
                title: movie.name,
                sub: [movie.year, movie.quality].filter(Boolean).join(" · "),
                logo: movie.logo,
                kind: "movie",
                href: `#/movie/${movie.id}`,
              })
            }
            onEnded={() => removeVodProgress(progressKey)}
          />

          {/* info card */}
          <div className="flex flex-wrap items-start gap-5 rounded-2xl glass p-5 md:p-6">
            <div className="aspect-[2/3] w-28 flex-none overflow-hidden rounded-xl border border-white/10 md:w-36">
              <PosterImage logo={movie.logo} name={movie.name} className="h-full w-full" />
            </div>

            <div className="min-w-0 flex-1">
              <h1 className="text-xl font-bold tracking-tight md:text-2xl">{movie.name}</h1>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                {movie.year && (
                  <span className="flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5" /> {movie.year}
                  </span>
                )}
                {movie.quality && (
                  <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                    {movie.quality}
                  </span>
                )}
                {movie.lang && (
                  <span className="flex items-center gap-1.5">
                    <Languages className="h-3.5 w-3.5" /> {movie.lang}
                  </span>
                )}
                <span className="flex items-center gap-1.5">
                  <Tag className="h-3.5 w-3.5" /> {movie.cat}
                </span>
                <span className="rounded-full bg-white/5 px-2 py-0.5 font-mono text-[10px] uppercase text-white/60">
                  {movie.ext}
                </span>
              </div>
              <p className="mt-2.5 max-w-2xl text-xs leading-relaxed text-muted-foreground/80">
                Streamed on demand through the StreamPlay secure relay with instant seeking.
                {movie.ext === "mkv" &&
                  " This title ships as Matroska (mkv) — most modern browsers play it, but some HEVC encodes may not render."}
                {movie.lang && movie.lang !== "EN" && ` Audio track is ${movie.lang} as packaged by the provider.`}
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button
                  onClick={() => navigate(`#/movies?cat=${encodeURIComponent(movie.cat)}`)}
                  className="rounded-full glass px-4 py-2 text-xs font-medium text-white/85 transition-all hover:bg-white/10 hover:text-white"
                >
                  More in {movie.cat}
                </button>
                <button
                  onClick={share}
                  aria-label="Copy movie link"
                  className="flex h-9 w-9 items-center justify-center rounded-full glass text-white/85 transition-all hover:scale-105 hover:text-white"
                >
                  <Link2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          {similar && similar.length > 0 && (
            <section aria-label="More like this" className="rise-in">
              <h2 className="mb-3 text-lg font-bold tracking-tight">More in {movie.cat}</h2>
              <div className="elegant-scroll -mx-1 flex gap-3 overflow-x-auto px-1 pb-2">
                {similar.map((m) => (
                  <div key={m.id} className="w-[110px] flex-none sm:w-[124px]">
                    <PosterCard
                      href={`#/movie/${m.id}`}
                      logo={m.logo}
                      name={m.name}
                      meta={[m.year, m.quality].filter(Boolean).join(" · ")}
                    />
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  )
}
