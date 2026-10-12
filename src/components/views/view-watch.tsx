"use client"

import { useEffect, useState } from "react"
import { ArrowLeft, BadgeCheck, ExternalLink, Globe2, Heart, Link2, SignalHigh } from "lucide-react"
import { toast } from "sonner"
import { VideoPlayer } from "@/components/tv/video-player"
import { ChannelRail } from "@/components/tv/channel-rail"
import { ChannelLogo } from "@/components/tv/channel-logo"
import { SignalCheck } from "@/components/tv/signal-check"
import { useCatalogLookups, useRail } from "@/hooks/use-catalog"
import { fetchChannel } from "@/lib/api"
import { navigate } from "@/lib/router"
import { useStreamPlay } from "@/lib/store"
import { cn } from "@/lib/utils"
import { flagFromCode, formatCount } from "@/lib/visuals"
import type { ChannelFull } from "@/lib/types"

export function ViewWatch({ id }: { id: string }) {
  const [data, setData] = useState<{
    for: string
    channel?: ChannelFull
    missing?: boolean
  } | null>(null)
  const { meta, countryNames, getCountryName, categoryNames } = useCatalogLookups()
  const favs = useStreamPlay((s) => s.favs)
  const toggleFav = useStreamPlay((s) => s.toggleFav)
  const addRecent = useStreamPlay((s) => s.addRecent)

  useEffect(() => {
    const ac = new AbortController()
    fetchChannel(id, ac.signal)
      .then((ch) => setData({ for: id, channel: ch }))
      .catch((err) => {
        if (err.name !== "AbortError") setData({ for: id, missing: true })
      })
    return () => ac.abort()
  }, [id])

  // derived, staleness-guarded
  const channel = data?.for === id ? (data.channel ?? null) : null
  const notFound = data?.for === id ? Boolean(data.missing) : false

  const isFav = channel ? favs.includes(channel.id) : false

  // record viewing history once the channel resolves
  useEffect(() => {
    if (channel) addRecent(channel.id)
  }, [channel, addRecent])

  // similar: same primary category, else same country, else trending
  const similarCategory = channel?.categories[0]
  const similarCountry = !similarCategory ? channel?.country ?? undefined : undefined
  const similar = useRail(
    similarCategory
      ? { category: similarCategory, limit: 14, sort: "shuffle" as const }
      : { country: similarCountry, limit: 14, sort: "shuffle" as const },
    [id, similarCategory, similarCountry]
  )

  const share = async () => {
    const url = `${location.origin}${location.pathname}#/watch/${encodeURIComponent(id)}`
    try {
      await navigator.clipboard.writeText(url)
      toast.success("Channel link copied to clipboard")
    } catch {
      toast.error("Could not copy link")
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-4 pb-10 pt-24 md:px-8">
      <button
        onClick={() => history.back()}
        className="mb-4 flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Back
      </button>

      {notFound && (
        <div className="flex flex-col items-center gap-4 rounded-2xl glass py-28 text-center">
          <Globe2 className="h-10 w-10 text-muted-foreground/50" />
          <div>
            <p className="text-xl font-semibold">Channel not found</p>
            <p className="mt-1 text-sm text-muted-foreground">
              This frequency may have drifted out of the catalog.
            </p>
          </div>
          <button
            onClick={() => navigate("#/browse")}
            className="rounded-full bg-gradient-to-r from-[#E5093A] to-[#C20442] px-6 py-2.5 text-sm font-semibold text-white transition-transform hover:scale-105"
          >
            Browse all channels
          </button>
        </div>
      )}

      {!channel && !notFound && (
        <div className="w-full">
          <div className="shimmer aspect-video w-full rounded-2xl" />
          <div className="shimmer mt-5 h-7 w-72 rounded-lg" />
          <div className="shimmer mt-3 h-4 w-48 rounded" />
        </div>
      )}

      {channel && (
        <div className="rise-in space-y-6">
          <VideoPlayer channel={channel} onDismiss={() => history.back()} />

          {/* community signal health (renders only when Supabase is wired) */}
          <SignalCheck channelId={channel.id} />

          {/* channel info */}
          <div className="flex flex-wrap items-start gap-5 rounded-2xl glass p-5 md:p-6">
            <div className="h-20 w-28 flex-none overflow-hidden rounded-xl md:h-24 md:w-36">
              <ChannelLogo logo={channel.logo} name={channel.name} className="h-full w-full bg-white/5 object-contain p-2" />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl font-bold tracking-tight md:text-2xl">{channel.name}</h1>
                {channel.verified === 1 && (
                  <span
                    title="Verified in the Free-TV curated playlist"
                    className="flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-300"
                  >
                    <BadgeCheck className="h-3.5 w-3.5" /> Free-TV Verified
                  </span>
                )}
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  {flagFromCode(channel.country)} {getCountryName(channel.country)}
                </span>
                <span className="text-white/20">·</span>
                <span>{channel.categories.map((c) => categoryNames[c] ?? c).join(", ") || "General"}</span>
                {channel.quality && (
                  <>
                    <span className="text-white/20">·</span>
                    <span className="font-mono text-emerald-300">{channel.quality}</span>
                  </>
                )}
                <span className="text-white/20">·</span>
                <span className="flex items-center gap-1 font-mono">
                  <SignalHigh className="h-3.5 w-3.5" /> {channel.sources.length} source
                  {channel.sources.length > 1 ? "s" : ""}
                </span>
              </div>

              {meta && (
                <p className="mt-2.5 max-w-2xl text-xs leading-relaxed text-muted-foreground/80">
                  {channel.sources.length > 1
                    ? `StreamPlay automatically fails over across ${channel.sources.length} public sources; secure relay mode can route around CORS, mixed-content and user-agent restrictions.`
                    : "This channel exposes a single public source. If the signal fails, it may be offline or geo-restricted in your region."}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  toggleFav(channel.id)
                  if (!isFav) toast.success(`${channel.name} saved to favorites`)
                }}
                aria-label={isFav ? "Remove from favorites" : "Add to favorites"}
                className={cn(
                  "flex h-11 items-center gap-2 rounded-full px-4 text-sm font-medium transition-all hover:scale-105 active:scale-95",
                  isFav
                    ? "border border-rose-400/40 bg-rose-500/15 text-rose-300"
                    : "glass text-white/85 hover:text-white"
                )}
              >
                <Heart className={cn("h-4 w-4", isFav && "fill-rose-400 text-rose-400")} />
                {isFav ? "Saved" : "Save"}
              </button>
              <button
                onClick={share}
                aria-label="Copy channel link"
                className="flex h-11 w-11 items-center justify-center rounded-full glass text-white/85 transition-all hover:scale-105 hover:text-white"
              >
                <Link2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          <ChannelRail
            title="Similar frequencies"
            subtitle={
              similarCategory
                ? `More ${categoryNames[similarCategory] ?? similarCategory} channels`
                : undefined
            }
            channels={similar?.filter((c) => c.id !== channel.id) ?? null}
            countryNameFor={(c) => countryNames[c.country ?? ""]}
            onSeeAll={
              similarCategory
                ? () => navigate(`#/browse?category=${similarCategory}`)
                : undefined
            }
          />

          {meta && (
            <p className="pt-2 text-center font-mono text-[10px] tracking-wider text-muted-foreground/60">
              SOURCING {formatCount(meta.stats.streams)} STREAMS · {formatCount(meta.stats.channels)} CHANNELS ·{" "}
              {meta.stats.countries} COUNTRIES
            </p>
          )}
        </div>
      )}
    </div>
  )
}
