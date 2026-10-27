"use client"

/**
 * StreamPlay homepage — approved 2026 redesign + owner additions (2026-10-12).
 * Spotlight hero (seven verified slides) + sections wired to REAL data:
 *   1. Continue Watching — real playback progress (localStorage) with resume,
 *      falling back to recently-watched channels, else an honest empty state
 *   2. Trending Now — highest-ranked live channels (catalogue score)
 *   3. Live TV — sports/live channels + the full directory card
 *   4. Movies — real Zeo catalogue (deduped), View all → #/movies
 *   5. Animated Movies — real "Animation" category rail, View all → #/movies?cat=Animation
 *   6. Series — real Zeo series, View all → #/series
 *   7. New Releases — newest release years, honestly labeled
 *   8. {currentYear} Releases — titles from the current release year
 */
import { useEffect, useState } from "react"
import { SpotlightHero } from "@/components/home/hero"
import { CatalogStatsStrip } from "@/components/home/stats-strip"
import { HomeRow, ResumeCard, DirectoryCard, ContinueEmptyState } from "@/components/home/row"
import { ChannelCard } from "@/components/tv/channel-card"
import { PosterCard } from "@/components/tv/vod-card"
import { useChannelList, useCatalogLookups, useRail } from "@/hooks/use-catalog"
import { fetchVodMovies, fetchVodSeries, type VodMovie, type VodSeries } from "@/lib/vod"
import { useStreamPlay, vodContinueList } from "@/lib/store"
import { navigate } from "@/lib/router"

const RAIL_SIZE = 18

export function ViewHome() {
  return (
    <div className="pb-4">
      <SpotlightHero />
      <div className="mx-auto max-w-[1360px] px-5 pt-8 md:px-12 max-[760px]:px-4">
        {/* catalogue-scale strip (real counts from the daily-synced dataset) */}
        <CatalogStatsStrip />
        {/* single, visible page H1 (SEO + a11y): describes the whole homepage */}
        <h1 className="mb-[26px] text-[26px] font-bold leading-[1.2] tracking-[-0.7px] max-[760px]:text-[21px] max-[760px]:mb-5">
          Discover Movies, Series &amp; Live TV
        </h1>
        <ContinueWatchingRow />
        <TrendingRow />
        <LiveTvRow />
        <MoviesRow />
        <AnimationRow />
        <SeriesRow />
        <NewReleasesRow />
        <ReleasesThisYearRow />
      </div>
    </div>
  )
}

// ---------- 1. Continue Watching ----------

function ContinueWatchingRow() {
  const hydrated = useStreamPlay((s) => s.hydrated)
  const recents = useStreamPlay((s) => s.recents)
  const { countryNames } = useCatalogLookups()

  const vodEntries = hydrated ? vodContinueList().slice(0, 12) : []
  const wantsChannels = hydrated && vodEntries.length === 0 && recents.length > 0
  const recentChannels = useChannelList(
    wantsChannels ? recents.map((r) => r.id).slice(0, 12) : []
  )

  if (!hydrated) {
    return (
      <HomeRow title="Continue Watching" subtitle="Pick up right where you left off.">
        <RailSkeleton label="Continue Watching" />
      </HomeRow>
    )
  }

  if (vodEntries.length > 0) {
    return (
      <HomeRow
        title="Continue Watching"
        subtitle="Pick up right where you left off."
        onViewAll={() => navigate("#/favorites")}
      >
        {vodEntries.map((e) => (
          <ResumeCard key={e.key} entry={e} />
        ))}
      </HomeRow>
    )
  }

  // no VOD progress yet — fall back to recently watched live channels
  if (wantsChannels && recentChannels === null) {
    return (
      <HomeRow title="Continue Watching" subtitle="Pick up right where you left off.">
        <RailSkeleton label="Continue Watching" />
      </HomeRow>
    )
  }

  if (recentChannels && recentChannels.length > 0) {
    return (
      <HomeRow
        title="Continue Watching"
        subtitle="The channels you watched recently."
        onViewAll={() => navigate("#/favorites")}
      >
        {recentChannels.map((ch) => (
          <ChannelCard key={ch.id} channel={ch} countryName={countryNames[ch.country ?? ""]} />
        ))}
      </HomeRow>
    )
  }

  return (
    <HomeRow title="Continue Watching" subtitle="Pick up right where you left off." block>
      <ContinueEmptyState />
    </HomeRow>
  )
}

// ---------- 2. Trending Now ----------

function TrendingRow() {
  const { countryNames } = useCatalogLookups()
  const trending = useRail({ limit: RAIL_SIZE })

  return (
    <HomeRow
      title="Trending Now"
      subtitle="Highest-ranked channels across the network right now."
      onViewAll={() => navigate("#/browse")}
    >
      {!trending ? (
        <RailSkeleton label="Trending Now" />
      ) : (
        trending.map((ch) => (
          <ChannelCard key={ch.id} channel={ch} countryName={countryNames[ch.country ?? ""]} />
        ))
      )}
    </HomeRow>
  )
}

// ---------- 3. Live TV ----------

function LiveTvRow() {
  const { countryNames, meta } = useCatalogLookups()
  const sports = useRail({ category: "sports", limit: RAIL_SIZE - 1 })
  const healthy = meta?.stats?.healthy
  const channelTotal = meta?.stats?.channels
    ? `${meta.stats.channels.toLocaleString()}+`
    : "26,000+"

  return (
    <HomeRow
      id="sp-livetv"
      title="Live TV"
      subtitle={
        healthy
          ? `Explore sports and live television — ${healthy.toLocaleString()} channels recently confirmed working, ranked first in the full ${channelTotal} directory.`
          : `Explore sports and live television — ${channelTotal} channels in the full directory.`
      }
      onViewAll={() => navigate("#/browse")}
    >
      {!sports ? (
        <RailSkeleton label="Live TV" />
      ) : (
        <>
          {sports.map((ch) => (
            <ChannelCard key={ch.id} channel={ch} countryName={countryNames[ch.country ?? ""]} />
          ))}
          <DirectoryCard />
        </>
      )}
    </HomeRow>
  )
}

// ---------- 4. Movies ----------

function MoviesRow() {
  const [data, setData] = useState<{ items: VodMovie[]; total: number } | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const ac = new AbortController()
    fetchVodMovies({ sort: "az", limit: RAIL_SIZE, signal: ac.signal })
      .then((page) => setData({ items: page.items, total: page.total }))
      .catch(() => setFailed(true))
    return () => ac.abort()
  }, [])

  return (
    <HomeRow
      title="Movies"
      subtitle={
        data
          ? `Thrillers, space adventures and family favourites — ${data.total.toLocaleString()} titles in the catalogue.`
          : "Thrillers, space adventures and family favourites from the movie catalogue."
      }
      onViewAll={() => navigate("#/movies")}
    >
      {!data && !failed && <RailSkeleton variant="poster" label="Movies" />}
      {failed && <LoadNote label="movies" />}
      {data &&
        data.items.map((m) => (
          <PosterCard
            key={m.id}
            href={`#/movie/${m.id}`}
            logo={m.logo || undefined}
            name={m.name}
            meta={[m.year, m.quality].filter(Boolean).join(" · ") || undefined}
          />
        ))}
    </HomeRow>
  )
}

// ---------- 5. Animated Movies ----------

function AnimationRow() {
  const [data, setData] = useState<{ items: VodMovie[]; total: number } | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const ac = new AbortController()
    fetchVodMovies({ cat: "Animation", sort: "az", limit: RAIL_SIZE, signal: ac.signal })
      .then((page) => setData({ items: page.items, total: page.total }))
      .catch(() => setFailed(true))
    return () => ac.abort()
  }, [])

  return (
    <HomeRow
      title="Animated Movies"
      subtitle={
        data
          ? `Animation, anime and family favourites — ${data.total.toLocaleString()} titles in the catalogue.`
          : "Animation, anime and family favourites from the movie catalogue."
      }
      onViewAll={() => navigate("#/movies?cat=Animation")}
    >
      {!data && !failed && <RailSkeleton variant="poster" label="Animated Movies" />}
      {failed && <LoadNote label="animated movies" />}
      {data &&
        data.items.map((m) => (
          <PosterCard
            key={m.id}
            href={`#/movie/${m.id}`}
            logo={m.logo || undefined}
            name={m.name}
            meta={[m.year, m.quality].filter(Boolean).join(" · ") || undefined}
          />
        ))}
    </HomeRow>
  )
}

// ---------- 6. Series ----------

function SeriesRow() {
  const [data, setData] = useState<{ items: VodSeries[]; total: number } | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const ac = new AbortController()
    fetchVodSeries({ sort: "newest", limit: RAIL_SIZE, signal: ac.signal })
      .then((page) => setData({ items: page.items, total: page.total }))
      .catch(() => setFailed(true))
    return () => ac.abort()
  }, [])

  return (
    <HomeRow
      title="Series"
      subtitle={
        data
          ? `Your next story, one episode at a time — ${data.total.toLocaleString()} series.`
          : "Your next story, one episode at a time."
      }
      onViewAll={() => navigate("#/series")}
    >
      {!data && !failed && <RailSkeleton variant="poster" label="Series" />}
      {failed && <LoadNote label="series" />}
      {data &&
        data.items.map((s) => (
          <PosterCard
            key={s.id}
            href={`#/show/${s.id}`}
            logo={s.logo || undefined}
            name={s.name}
            meta={[s.year, `${s.eps} ep${s.eps === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}
          />
        ))}
    </HomeRow>
  )
}

// ---------- 7. New Releases ----------

function NewReleasesRow() {
  const [items, setItems] = useState<VodMovie[] | null>(null)
  const [failed, setFailed] = useState(false)
  const thisYear = new Date().getFullYear()

  useEffect(() => {
    const ac = new AbortController()
    fetchVodMovies({ sort: "newest", limit: RAIL_SIZE, signal: ac.signal })
      .then((page) => setItems(page.items))
      .catch(() => setFailed(true))
    return () => ac.abort()
  }, [])

  return (
    <HomeRow
      title="New Releases"
      subtitle="Newest release years first — recently surfaced in the catalogue."
      onViewAll={() => navigate("#/movies?sort=newest")}
    >
      {!items && !failed && <RailSkeleton variant="poster" label="New Releases" />}
      {failed && <LoadNote label="new releases" />}
      {items &&
        items.map((m) => (
          <PosterCard
            key={m.id}
            href={`#/movie/${m.id}`}
            logo={m.logo || undefined}
            name={m.name}
            badge={m.year === thisYear ? "NEW" : undefined}
            meta={[m.year, m.quality].filter(Boolean).join(" · ") || undefined}
          />
        ))}
    </HomeRow>
  )
}

// ---------- 8. {currentYear} Releases ----------

function ReleasesThisYearRow() {
  const [items, setItems] = useState<VodMovie[] | null>(null)
  const [total, setTotal] = useState<number | null>(null)
  const [failed, setFailed] = useState(false)
  const thisYear = new Date().getFullYear()

  useEffect(() => {
    const ac = new AbortController()
    fetchVodMovies({ year: thisYear, sort: "newest", limit: RAIL_SIZE, signal: ac.signal })
      .then((page) => {
        setItems(page.items)
        setTotal(page.total)
      })
      .catch(() => setFailed(true))
    return () => ac.abort()
  }, [thisYear])

  // no titles for this release year yet — the section stays hidden (honest UI)
  if (!failed && total === 0) return null

  return (
    <HomeRow
      title={`${thisYear} Releases`}
      subtitle={
        total != null
          ? `Everything from the ${thisYear} crop — ${total.toLocaleString()} titles in the catalogue.`
          : `Everything from the ${thisYear} crop, newly surfaced in the catalogue.`
      }
      onViewAll={() => navigate("#/movies?sort=newest")}
    >
      {!items && !failed && <RailSkeleton variant="poster" label={`${thisYear} Releases`} />}
      {failed && <LoadNote label={`${thisYear} releases`} />}
      {items &&
        items.map((m) => (
          <PosterCard
            key={m.id}
            href={`#/movie/${m.id}`}
            logo={m.logo || undefined}
            name={m.name}
            meta={[m.year, m.quality].filter(Boolean).join(" · ") || undefined}
          />
        ))}
    </HomeRow>
  )
}

// ---------- shared bits ----------

function LoadNote({ label }: { label: string }) {
  return (
    <p className="py-6 text-xs text-white/55">
      The {label} catalogue could not be loaded just now. Please try again shortly.
    </p>
  )
}

function RailSkeleton({ variant, label }: { variant?: "landscape" | "poster"; label: string }) {
  return (
    <div aria-label={`Loading ${label}`} className="contents">
      {Array.from({ length: variant === "poster" ? 8 : 6 }).map((_, i) =>
        variant === "poster" ? (
          <div key={i} className="min-w-0 [scroll-snap-align:start]">
            <div className="shimmer aspect-[2/3] w-full rounded-xl" />
            <div className="shimmer mt-2 h-3 w-3/4 rounded" />
          </div>
        ) : (
          <div key={i} className="min-w-0 [scroll-snap-align:start]">
            <div className="shimmer aspect-[1.63] w-full rounded-lg" />
            <div className="shimmer mt-2 h-3 w-2/3 rounded" />
          </div>
        )
      )}
    </div>
  )
}
