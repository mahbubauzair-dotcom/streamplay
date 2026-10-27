"use client"

import { useEffect, useState } from "react"

/**
 * Homepage catalogue-scale strip — four stat cards (Channels / Movies /
 * World Series / Series Episodes) in the owner-approved reference layout:
 * big bold numbers with muted labels, k-formatted (26k, 90k, 8.9k, 356k).
 * Every number comes from the SAME endpoints the discovery pages browse, so
 * the cards can never disagree with /movies, /webseries or /live-tv:
 *   - channels: /api/catalog/meta (stats.channels — the live-TV directory)
 *   - movies:   /api/catalog/movies total (the exact pool /movies browses)
 *   - series:   /api/catalog/series total (the exact pool /webseries browses)
 *   - episodes: /api/catalog/series episodesTotal (episode rows reachable
 *     through that exact pool — 100% of the dataset; /api/zeo/meta episodes
 *     stays as fallback and is identical once the pool covers every series)
 * No invented data: if an endpoint is unavailable the affected card renders
 * an em dash.
 */

interface CatalogSeriesList {
  total: number
  /** episode rows reachable through this exact pool (see /api/catalog/series) */
  episodesTotal?: number
}

interface ZeoMeta {
  episodes: number
}

interface CatalogMetaLite {
  stats?: { channels?: number }
}

/** k-format: 8,866 → "8.9k"; 26,319 → "26k"; 355,544 → "356k". */
export function formatCompact(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "—"
  if (n < 1000) return String(Math.round(n))
  if (n < 10_000) return `${(n / 1000).toFixed(1)}k`
  return `${Math.round(n / 1000)}k`
}

export function CatalogStatsStrip() {
  const [channels, setChannels] = useState<number | null>(null)
  const [movies, setMovies] = useState<number | null>(null)
  const [series, setSeries] = useState<number | null>(null)
  const [episodes, setEpisodes] = useState<number | null>(null)

  useEffect(() => {
    let alive = true

    fetch("/api/catalog/meta")
      .then((r) => (r.ok ? (r.json() as Promise<CatalogMetaLite>) : null))
      .then((d) => {
        if (alive && d?.stats?.channels != null) setChannels(d.stats.channels)
      })
      .catch(() => {})

    fetch("/api/catalog/movies?limit=1")
      .then((r) => (r.ok ? (r.json() as Promise<CatalogSeriesList>) : null))
      .then((d) => {
        if (alive && typeof d?.total === "number") setMovies(d.total)
      })
      .catch(() => {})

    fetch("/api/catalog/series?limit=1")
      .then((r) => (r.ok ? (r.json() as Promise<CatalogSeriesList>) : null))
      .then((d) => {
        if (!alive || d == null) return
        if (typeof d.total === "number") setSeries(d.total)
        if (typeof d.episodesTotal === "number") setEpisodes(d.episodesTotal)
      })
      .catch(() => {})

    fetch("/api/zeo/meta")
      .then((r) => (r.ok ? (r.json() as Promise<ZeoMeta>) : null))
      .then((d) => {
        // fallback only — the pool-exact episodesTotal wins when present
        if (alive && typeof d?.episodes === "number") {
          setEpisodes((prev) => (prev == null ? d.episodes : prev))
        }
      })
      .catch(() => {})

    return () => {
      alive = false
    }
  }, [])

  const cards: { label: string; value: number | null }[] = [
    { label: "Channels", value: channels },
    { label: "Movies", value: movies },
    { label: "World Series", value: series },
    { label: "Series Episodes", value: episodes },
  ]

  return (
    <section aria-label="Catalogue size" className="mb-[30px] max-[760px]:mb-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
        {cards.map((c) => (
          <div
            key={c.label}
            className="relative overflow-hidden rounded-lg border border-white/15 bg-gradient-to-r from-[#161923] to-[#11121a] px-5 py-4 max-[760px]:px-4 max-[760px]:py-3"
          >
            {/* accent edge — same gradient family as the hero progress bar */}
            <span
              aria-hidden
              className="absolute inset-y-0 left-0 w-[3px] bg-gradient-to-b from-[#FF4D6D] to-[#C20442]"
            />
            <div
              className="text-[26px] font-bold leading-none tracking-[-0.5px] text-white tabular-nums max-[760px]:text-[21px]"
              data-testid={`stat-${c.label.toLowerCase().replace(/\s+/g, "-")}`}
            >
              {c.value == null ? "—" : formatCompact(c.value)}
            </div>
            <div className="mt-2 text-xs font-medium text-white/55 max-[760px]:text-[10px]">
              {c.label}
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
