"use client"

import { Activity, BadgeCheck, Globe2, Radio } from "lucide-react"
import { HeroCarousel } from "@/components/tv/hero-carousel"
import { CountrySection } from "@/components/tv/country-grid"
import { ChannelRail } from "@/components/tv/channel-rail"
import { useChannelList, useCatalogLookups, useRail } from "@/hooks/use-catalog"
import { useStreamPlay } from "@/lib/store"
import { formatCount } from "@/lib/visuals"
import { navigate } from "@/lib/router"

export function ViewHome() {
  const { meta, categoryNames, countryNames } = useCatalogLookups()
  const recents = useStreamPlay((s) => s.recents)
  const hydrated = useStreamPlay((s) => s.hydrated)

  const featured = useChannelList(meta?.featured ?? [])
  const trending = useRail({ limit: 24 })
  const verified = useRail({ limit: 24, verified: true })
  const shuffle = useRail({ limit: 24, sort: "shuffle" })
  const news = useRail({ category: "news", limit: 20 })
  const sports = useRail({ category: "sports", limit: 20 })
  const movies = useRail({ category: "movies", limit: 20 })
  const music = useRail({ category: "music", limit: 20 })
  const kids = useRail({ category: "kids", limit: 20 })
  const documentary = useRail({ category: "documentary", limit: 20 })
  const recentChannels = useChannelList(hydrated ? recents.map((r) => r.id).slice(0, 16) : [])

  const stats = meta?.stats

  return (
    <div className="pb-8">
      {featured && featured.length > 0 && (
        <HeroCarousel
          channels={featured}
          categoryNames={categoryNames}
          countryNames={countryNames}
        />
      )}
      {featured === null && <HeroSkeleton />}

      <div className="mx-auto max-w-7xl space-y-9 px-5 pt-10 md:px-8">
        {meta && meta.countries.length > 0 && <CountrySection countries={meta.countries} />}

        {recentChannels && recentChannels.length > 0 && (
          <ChannelRail
            title="Continue watching"
            subtitle="Pick up where the signal left off"
            channels={recentChannels}
            countryNameFor={(c) => countryNames[c.country ?? ""]}
            onSeeAll={() => navigate("#/favorites")}
          />
        )}

        <ChannelRail
          title="Trending on the network"
          subtitle="Highest-ranked channels across the globe"
          channels={trending}
          countryNameFor={(c) => countryNames[c.country ?? ""]}
          onSeeAll={() => navigate("#/browse")}
        />

        <ChannelRail
          title="Free-TV Verified"
          subtitle="Hand-curated in the Free-TV quality playlist — the most reliable signals"
          channels={verified}
          countryNameFor={(c) => countryNames[c.country ?? ""]}
          onSeeAll={() => navigate("#/browse?verified=1")}
        />

        <ChannelRail
          title="News — around the clock"
          channels={news}
          countryNameFor={(c) => countryNames[c.country ?? ""]}
          onSeeAll={() => navigate("#/browse?category=news")}
        />

        <ChannelRail
          title="Sports arenas"
          channels={sports}
          countryNameFor={(c) => countryNames[c.country ?? ""]}
          onSeeAll={() => navigate("#/browse?category=sports")}
        />

        <ChannelRail
          title="Movies & series"
          channels={movies}
          countryNameFor={(c) => countryNames[c.country ?? ""]}
          onSeeAll={() => navigate("#/browse?category=movies")}
        />

        <ChannelRail
          title="Music, non-stop"
          channels={music}
          countryNameFor={(c) => countryNames[c.country ?? ""]}
          onSeeAll={() => navigate("#/browse?category=music")}
        />

        <ChannelRail
          title="For the kids"
          channels={kids}
          countryNameFor={(c) => countryNames[c.country ?? ""]}
          onSeeAll={() => navigate("#/browse?category=kids")}
        />

        <ChannelRail
          title="Documentary & discovery"
          channels={documentary}
          countryNameFor={(c) => countryNames[c.country ?? ""]}
          onSeeAll={() => navigate("#/browse?category=documentary")}
        />

        <ChannelRail
          title="Today's mix — a fresh shuffle"
          subtitle="A different slice of the planet every day"
          channels={shuffle}
          countryNameFor={(c) => countryNames[c.country ?? ""]}
          onSeeAll={() => navigate("#/browse?sort=shuffle")}
        />

        {/* mission-control stats band */}
        {stats && (
          <section className="grain relative overflow-hidden rounded-2xl glass px-6 py-7 md:px-10">
            <div className="absolute inset-0 bg-[radial-gradient(70%_120%_at_20%_0%,oklch(0.4_0.15_300/0.22),transparent_65%)]" />
            <div className="relative grid grid-cols-2 gap-6 md:grid-cols-4">
              <StatChip icon={<Radio className="h-4 w-4 text-rose-300" />} value={formatCount(stats.channels)} label="Live channels" />
              <StatChip icon={<Globe2 className="h-4 w-4 text-rose-300" />} value={String(stats.countries)} label="Countries & regions" />
              <StatChip icon={<Activity className="h-4 w-4 text-emerald-300" />} value={formatCount(stats.streams)} label="Backup sources" />
              <StatChip icon={<BadgeCheck className="h-4 w-4 text-amber-300" />} value={formatCount(stats.verified)} label="Verified signals" />
            </div>
          </section>
        )}
      </div>
    </div>
  )
}

function StatChip({ icon, value, label }: { icon: React.ReactNode; value: string; label: string }) {
  return (
    <div className="flex items-center gap-3.5">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/6">{icon}</div>
      <div>
        <p className="font-mono text-xl font-bold tracking-tight">{value}</p>
        <p className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</p>
      </div>
    </div>
  )
}

function HeroSkeleton() {
  return (
    <div className="relative h-[68vh] min-h-[480px] w-full overflow-hidden">
      <div className="shimmer absolute inset-0" />
      <div className="absolute inset-0 bg-gradient-to-t from-background via-transparent to-transparent" />
      <div className="relative mx-auto flex h-full max-w-7xl flex-col justify-center px-5 md:px-10">
        <div className="shimmer h-8 w-64 rounded-full" />
        <div className="shimmer mt-5 h-14 w-3/4 max-w-2xl rounded-2xl" />
        <div className="shimmer mt-4 h-4 w-48 rounded-full" />
        <div className="shimmer mt-8 h-12 w-52 rounded-full" />
      </div>
    </div>
  )
}
