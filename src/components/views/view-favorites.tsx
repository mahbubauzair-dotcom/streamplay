"use client"

import { useEffect, useState } from "react"
import { Download, Heart, History } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { ChannelCard } from "@/components/tv/channel-card"
import { useCatalogLookups } from "@/hooks/use-catalog"
import { useStreamPlay } from "@/lib/store"
import { navigate } from "@/lib/router"
import type { ChannelListItem, ChannelFull } from "@/lib/types"

export function ViewFavorites() {
  const favs = useStreamPlay((s) => s.favs)
  const recents = useStreamPlay((s) => s.recents)
  const hydrated = useStreamPlay((s) => s.hydrated)
  const { countryNames } = useCatalogLookups()
  const [favData, setFavData] = useState<{ for: string; items: ChannelListItem[] } | null>(null)
  const [recentData, setRecentData] = useState<{ for: string; items: ChannelListItem[] } | null>(null)

  const favKey = hydrated ? favs.join(",") : ""
  const recentKey = hydrated
    ? recents
        .map((r) => r.id)
        .join(",")
    : ""

  useEffect(() => {
    if (!favKey) return
    let alive = true
    fetch(`/api/catalog/channels?ids=${favKey}`)
      .then((r) => r.json())
      .then((d: { items: ChannelFull[] }) => {
        if (!alive) return
        // keep the user's own ordering (newest first)
        const map = new Map(d.items.map((c) => [c.id, c]))
        const ordered = favKey.split(",").map((id) => map.get(id)).filter(Boolean)
        setFavData({ for: favKey, items: ordered as ChannelListItem[] })
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [favKey])

  useEffect(() => {
    if (!recentKey) return
    let alive = true
    fetch(`/api/catalog/channels?ids=${recentKey}`)
      .then((r) => r.json())
      .then((d: { items: ChannelFull[] }) => {
        if (!alive) return
        const map = new Map(d.items.map((c) => [c.id, c]))
        const ordered = recentKey.split(",").map((id) => map.get(id)).filter(Boolean)
        setRecentData({ for: recentKey, items: ordered as ChannelListItem[] })
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [recentKey])

  // derived: empty list when no ids; stale-guarded list while loading
  const items: ChannelListItem[] | null = favKey
    ? favData && favData.for === favKey
      ? favData.items
      : null
    : []
  const recentItems: ChannelListItem[] | null = recentKey
    ? recentData && recentData.for === recentKey
      ? recentData.items
      : null
    : []

  const exportM3U = () => {
    if (!items || items.length === 0) return
    const lines = ["#EXTM3U"]
    for (const ch of items as ChannelFull[]) {
      const src = ch.sources?.[0]
      if (!src) continue
      lines.push(
        `#EXTINF:-1 tvg-id="${ch.id}" tvg-logo="${ch.logo ?? ""}" group-title="${ch.categories.join("; ") || "StreamPlay"}",${ch.name}`
      )
      lines.push(src.u)
    }
    const blob = new Blob([lines.join("\n")], { type: "audio/x-mpegurl" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = "streamplay-favorites.m3u"
    a.click()
    URL.revokeObjectURL(url)
    toast.success("Playlist exported — open it in VLC, IPTV Smarters or any M3U player")
  }

  return (
    <div className="mx-auto max-w-7xl px-5 pb-10 pt-24 md:px-8">
      <div className="rise-in mb-7 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight md:text-3xl">
            <Heart className="h-6 w-6 fill-rose-500 text-rose-500" />
            Your frequency list
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {items === null
              ? "Tuning in…"
              : `${items.length} saved channel${items.length === 1 ? "" : "s"} · stored locally in your browser`}
          </p>
        </div>
        {items && items.length > 0 && (
          <Button
            onClick={exportM3U}
            variant="outline"
            className="rounded-full border-white/15 bg-white/5 hover:bg-white/10"
          >
            <Download className="mr-2 h-4 w-4" /> Export M3U playlist
          </Button>
        )}
      </div>

      {items !== null && items.length > 0 ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 md:gap-4 lg:grid-cols-5 xl:grid-cols-6">
          {items.map((ch) => (
            <ChannelCard key={ch.id} channel={ch} countryName={countryNames[ch.country ?? ""]} />
          ))}
        </div>
      ) : items !== null ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl glass py-24 text-center">
          <Heart className="h-10 w-10 text-muted-foreground/40" />
          <p className="text-lg font-semibold">No saved channels yet</p>
          <p className="max-w-sm text-sm text-muted-foreground">
            Tap the heart on any channel to pin it here. Your list lives in this
            browser — no account, no tracking.
          </p>
          <Button
            onClick={() => navigate("#/browse")}
            className="mt-2 rounded-full bg-gradient-to-r from-[#E5093A] to-[#C20442] text-white"
          >
            Start browsing
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 md:gap-4 lg:grid-cols-5 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i}>
              <div className="shimmer aspect-video w-full rounded-xl" />
              <div className="shimmer mt-2 h-4 w-3/4 rounded" />
            </div>
          ))}
        </div>
      )}

      {recentItems && recentItems.length > 0 && (
        <section className="mt-12">
          <h2 className="mb-3 flex items-center gap-2 px-1 text-lg font-semibold tracking-tight">
            <History className="h-5 w-5 text-rose-300" /> Recently watched
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 md:gap-4 lg:grid-cols-5 xl:grid-cols-6">
            {recentItems.slice(0, 12).map((ch) => (
              <ChannelCard key={ch.id} channel={ch} countryName={countryNames[ch.country ?? ""]} />
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
