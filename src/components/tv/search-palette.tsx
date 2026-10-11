"use client"

import { useEffect, useRef, useState } from "react"
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Dices, Film, LayoutGrid, MonitorPlay, Tv } from "lucide-react"
import { fetchChannels } from "@/lib/api"
import { fetchVodMovies, fetchVodSeries } from "@/lib/vod"
import { navigate } from "@/lib/router"
import { flagFromCode } from "@/lib/visuals"
import { useStreamPlay } from "@/lib/store"
import type { ChannelListItem } from "@/lib/types"
import type { VodMovie, VodSeries } from "@/lib/vod"

const RECENT_SEARCH_KEY = "streamplay:recent-searches"
const LEGACY_RECENT_SEARCH_KEY = "orbit:recent-searches"

export function SearchPalette() {
  const open = useStreamPlay((s) => s.searchOpen)
  const setOpen = useStreamPlay((s) => s.setSearchOpen)
  const meta = useStreamPlay((s) => s.meta)
  const [query, setQuery] = useState("")
  const [results, setResults] = useState<{ for: string; items: ChannelListItem[] } | null>(null)
  const [vodResults, setVodResults] = useState<{ for: string; movies: VodMovie[]; series: VodSeries[] } | null>(null)
  const [recentSearches, setRecentSearches] = useState<string[]>(() =>
    typeof window === "undefined" ? [] : readRecentSearches()
  )
  const abort = useRef<AbortController | null>(null)

  useEffect(() => {
    const q = query.trim()
    if (q.length < 2) {
      return
    }
    const t = setTimeout(async () => {
      abort.current?.abort()
      abort.current = new AbortController()
      try {
        const page = await fetchChannels({ q, limit: 8, signal: abort.current.signal })
        setResults({ for: q, items: page.items })
      } catch {
        /* aborted */
      }
      try {
        const [movies, series] = await Promise.all([
          fetchVodMovies({ q, limit: 5, signal: abort.current.signal }),
          fetchVodSeries({ q, limit: 5, signal: abort.current.signal }),
        ])
        setVodResults({ for: q, movies: movies.items, series: series.items })
      } catch {
        /* aborted / vod unavailable */
      }
    }, 250)
    return () => clearTimeout(t)
  }, [query])

  const visibleResults =
    query.trim().length >= 2 && results?.for === query.trim() ? results.items : null
  const visibleVod =
    query.trim().length >= 2 && vodResults?.for === query.trim() ? vodResults : null
  const vodEmpty =
    visibleVod && visibleVod.movies.length === 0 && visibleVod.series.length === 0

  const go = (hash: string) => {
    setOpen(false)
    navigate(hash)
  }

  const search = (q: string) => {
    saveRecentSearch(q)
    go(`#/browse?q=${encodeURIComponent(q)}`)
  }

  const randomChannel = async () => {
    try {
      const res = await fetch("/api/catalog/channels?sort=shuffle&limit=1&verified=1")
      const data = (await res.json()) as { items: { id: string }[] }
      if (data.items[0]) go(`#/watch/${encodeURIComponent(data.items[0].id)}`)
    } catch {
      go("#/browse?sort=shuffle")
    }
  }

  return (
    <CommandDialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setQuery("") }} shouldFilter={false}>
      <CommandInput
        placeholder="Search channels, movies, series…"
        value={query}
        onValueChange={setQuery}
      />
      <CommandList className="elegant-scroll">
        {query.trim().length >= 2 && visibleResults && visibleResults.length === 0 && vodEmpty && (
          <CommandEmpty>No results for “{query}”.</CommandEmpty>
        )}

        {visibleVod && visibleVod.series.length > 0 && (
          <CommandGroup heading="Series">
            {visibleVod.series.map((s) => (
              <CommandItem
                key={`s-${s.id}`}
                value={`sv-${s.id}`}
                onSelect={() => go(`#/show/${s.id}`)}
                className="gap-3"
              >
                <MonitorPlay className="h-4 w-4 text-muted-foreground" />
                <span className="truncate">{s.name}</span>
                <span className="ml-auto font-mono text-[10px] uppercase text-muted-foreground">
                  {s.eps} eps
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        {visibleVod && visibleVod.movies.length > 0 && (
          <CommandGroup heading="Movies">
            {visibleVod.movies.map((m) => (
              <CommandItem
                key={`m-${m.id}`}
                value={`mv-${m.id}`}
                onSelect={() => go(`#/movie/${m.id}`)}
                className="gap-3"
              >
                <Film className="h-4 w-4 text-muted-foreground" />
                <span className="truncate">{m.name}</span>
                <span className="ml-auto font-mono text-[10px] uppercase text-muted-foreground">
                  {[m.year, m.lang].filter(Boolean).join(" · ")}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        {visibleResults && visibleResults.length > 0 && (
          <CommandGroup heading="Channels">
            {visibleResults.map((ch) => (
              <CommandItem
                key={ch.id}
                value={`ch-${ch.id}`}
                onSelect={() => {
                  saveRecentSearch(query.trim())
                  go(`#/watch/${encodeURIComponent(ch.id)}`)
                }}
                className="gap-3"
              >
                <span className="text-base leading-none">{flagFromCode(ch.country)}</span>
                <span className="truncate">{ch.name}</span>
                <span className="ml-auto font-mono text-[10px] uppercase text-muted-foreground">
                  {ch.quality ?? "live"}
                </span>
              </CommandItem>
            ))}
            <CommandItem
              value="see-all-results"
              onSelect={() => search(query.trim())}
              className="gap-3 text-rose-300"
            >
              <LayoutGrid className="h-4 w-4" />
              See all results for “{query.trim()}”
            </CommandItem>
          </CommandGroup>
        )}

        {query.trim().length < 2 && (
          <>
            {recentSearches.length > 0 && (
              <CommandGroup heading="Recent searches">
                {recentSearches.slice(0, 4).map((q) => (
                  <CommandItem key={q} value={`recent-${q}`} onSelect={() => search(q)}>
                    <Tv className="h-4 w-4 text-muted-foreground" />
                    {q}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            <CommandGroup heading="Quick actions">
              <CommandItem value="action-browse" onSelect={() => go("#/browse")}>
                <LayoutGrid className="h-4 w-4" />
                Browse all channels
              </CommandItem>
              <CommandItem value="action-movies" onSelect={() => go("#/movies")}>
                <Film className="h-4 w-4" />
                Browse movies
              </CommandItem>
              <CommandItem value="action-series" onSelect={() => go("#/series")}>
                <MonitorPlay className="h-4 w-4" />
                Browse series
              </CommandItem>
              <CommandItem value="action-random" onSelect={randomChannel}>
                <Dices className="h-4 w-4" />
                Surprise me — random verified channel
              </CommandItem>
            </CommandGroup>
            {meta && (
              <CommandGroup heading="Jump to category">
                {meta.categories.slice(0, 6).map((c) => (
                  <CommandItem
                    key={c.id}
                    value={`cat-${c.id}`}
                    onSelect={() => go(`#/browse?category=${c.id}`)}
                  >
                    <span className="font-mono text-[10px] text-muted-foreground">{c.count}</span>
                    {c.name}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </>
        )}
      </CommandList>
    </CommandDialog>
  )
}

function readRecentSearches(): string[] {
  if (typeof window === "undefined") return []
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCH_KEY)
    if (raw) return JSON.parse(raw) as string[]
    // one-time fallback to the legacy pre-rebrand key
    return JSON.parse(window.localStorage.getItem(LEGACY_RECENT_SEARCH_KEY) ?? "[]") as string[]
  } catch {
    return []
  }
}

function saveRecentSearch(q: string) {
  if (!q || typeof window === "undefined") return
  const next = [q, ...readRecentSearches().filter((s) => s !== q)].slice(0, 6)
  try {
    window.localStorage.setItem(RECENT_SEARCH_KEY, JSON.stringify(next))
  } catch {
    /* ignore */
  }
}
