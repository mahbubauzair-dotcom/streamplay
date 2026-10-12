"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Search, SlidersHorizontal, X } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { ChannelCard } from "@/components/tv/channel-card"
import { useCatalogLookups } from "@/hooks/use-catalog"
import { fetchChannels } from "@/lib/api"
import { useStreamPlay, type BrowseQuery } from "@/lib/store"
import { cn } from "@/lib/utils"
import type { ChannelListItem } from "@/lib/types"

interface ViewBrowseProps {
  params: BrowseQuery
}

const PAGE_SIZE = 60

export function ViewBrowse({ params }: ViewBrowseProps) {
  const { meta, countryNames, getCountryName } = useCatalogLookups()
  const [items, setItems] = useState<ChannelListItem[] | null>(null)
  const [total, setTotal] = useState(0)
  const [loadingMore, setLoadingMore] = useState(false)
  const [searchInput, setSearchInput] = useState(params.q)
  const abortRef = useRef<AbortController | null>(null)
  const gridRef = useRef<HTMLDivElement>(null)

  // keep local input in sync when the route changes externally (navbar etc.)
  useEffect(() => {
    setSearchInput(params.q)
  }, [params.q])

  // debounced sync of search input into the hash (replaceState — no history spam)
  useEffect(() => {
    const t = setTimeout(() => {
      if (searchInput !== params.q) {
        setParams({ q: searchInput }, "replace")
      }
    }, 400)
    return () => clearTimeout(t)
  }, [searchInput])

  const setParams = useCallback(
    (patch: Partial<BrowseQuery>, mode: "replace" | "push" = "push") => {
      const next: BrowseQuery = { ...params, ...patch }
      const sp = new URLSearchParams()
      if (next.q) sp.set("q", next.q)
      if (next.country) sp.set("country", next.country)
      if (next.category) sp.set("category", next.category)
      if (next.lang) sp.set("lang", next.lang)
      if (next.quality) sp.set("quality", next.quality)
      if (next.sort && next.sort !== "relevance") sp.set("sort", next.sort)
      if (next.verified) sp.set("verified", "1")
      const qs = sp.toString()
      const hash = `#/browse${qs ? `?${qs}` : ""}`
      if (mode === "replace") {
        history.replaceState(null, "", hash)
        window.dispatchEvent(new HashChangeEvent("hashchange"))
      } else {
        location.hash = hash
      }
    },
    [params]
  )

  // main data fetch — resets on any param change
  useEffect(() => {
    abortRef.current?.abort()
    const ac = new AbortController()
    abortRef.current = ac
    setItems(null)
    fetchChannels(
      {
        q: params.q || undefined,
        country: params.country || undefined,
        category: params.category || undefined,
        lang: params.lang || undefined,
        quality: params.quality || undefined,
        sort: params.sort as "relevance" | "name" | "shuffle",
        verified: params.verified,
        page: 1,
        limit: PAGE_SIZE,
        signal: ac.signal,
        swr: true,
      }
    )
      .then((page) => {
        setItems(page.items)
        setTotal(page.total)
      })
      .catch(() => {})
    return () => ac.abort()
  }, [params.q, params.country, params.category, params.lang, params.quality, params.sort, params.verified])

  const loadMore = async () => {
    if (!items) return
    setLoadingMore(true)
    try {
      const page = await fetchChannels({
        q: params.q || undefined,
        country: params.country || undefined,
        category: params.category || undefined,
        lang: params.lang || undefined,
        quality: params.quality || undefined,
        sort: params.sort as "relevance" | "name" | "shuffle",
        verified: params.verified,
        page: Math.floor(items.length / PAGE_SIZE) + 1,
        limit: PAGE_SIZE,
      })
      setItems((prev) => [...(prev ?? []), ...page.items])
    } catch {
      toast.error("Could not load more channels")
    } finally {
      setLoadingMore(false)
    }
  }

  const hasFilters = Boolean(params.q || params.country || params.category || params.lang || params.quality || params.verified || params.sort !== "relevance")

  const countryOptions = useMemo(() => meta?.countries ?? [], [meta])

  return (
    <div className="mx-auto max-w-7xl px-5 pb-10 pt-24 md:px-8">
      {/* header */}
      <div className="rise-in mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">
            {params.category
              ? (meta?.categories.find((c) => c.id === params.category)?.name ?? params.category)
              : "Browse the dial"}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {items === null ? "Scanning the spectrum…" : (
              <>
                <span className="font-mono text-foreground/90">{total.toLocaleString()}</span> channels
                {params.country && <> · {getCountryName(params.country)}</>}
                {params.lang && <> · {meta?.languages?.find((l) => l.code === params.lang)?.name ?? params.lang}</>}
                {params.quality && <> · {params.quality === "4k" ? "4K" : params.quality}</>}
                {params.q && <> matching “{params.q}”</>}
              </>
            )}
          </p>
        </div>
        {hasFilters && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              setParams({ q: "", country: "", category: "", lang: "", quality: "", sort: "relevance", verified: false })
            }
            className="text-muted-foreground hover:text-foreground"
          >
            <X className="mr-1 h-3.5 w-3.5" /> Clear filters
          </Button>
        )}
      </div>

      {/* filter bar */}
      <div className="sticky top-16 z-30 -mx-5 mb-6 border-y border-white/6 bg-background/80 px-5 py-3 backdrop-blur-xl md:-mx-8 md:px-8">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1 md:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search channels…"
              className="rounded-full border-white/10 bg-white/5 pl-9 h-10"
              aria-label="Search channels"
            />
          </div>

          {/* country */}
          <Select
            value={params.country || "all"}
            onValueChange={(v) => setParams({ country: v === "all" ? "" : v })}
          >
            <SelectTrigger className="h-10 w-[190px] rounded-full border-white/10 bg-white/5" aria-label="Filter by country">
              <SelectValue placeholder="All countries" />
            </SelectTrigger>
            <SelectContent className="elegant-scroll max-h-80">
              <SelectGroup>
                <SelectLabel className="font-mono text-[10px] tracking-widest">COUNTRY</SelectLabel>
                <SelectItem value="all">All countries</SelectItem>
                {countryOptions.map((c) => (
                  <SelectItem key={c.code} value={c.code}>
                    {c.flag} {c.name}{" "}
                    <span className="ml-1 font-mono text-[10px] text-muted-foreground">{c.count}</span>
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>

          {/* language */}
          <Select
            value={params.lang || "all"}
            onValueChange={(v) => setParams({ lang: v === "all" ? "" : v })}
          >
            <SelectTrigger className="h-10 w-[160px] rounded-full border-white/10 bg-white/5" aria-label="Filter by language">
              <SelectValue placeholder="All languages" />
            </SelectTrigger>
            <SelectContent className="elegant-scroll max-h-80">
              <SelectGroup>
                <SelectLabel className="font-mono text-[10px] tracking-widest">LANGUAGE</SelectLabel>
                <SelectItem value="all">All languages</SelectItem>
                {(meta?.languages ?? []).map((l) => (
                  <SelectItem key={l.code} value={l.code}>
                    {l.name}{" "}
                    <span className="ml-1 font-mono text-[10px] text-muted-foreground">{l.count}</span>
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>

          {/* quality */}
          <Select
            value={params.quality || "all"}
            onValueChange={(v) => setParams({ quality: v === "all" ? "" : v })}
          >
            <SelectTrigger className="h-10 w-[130px] rounded-full border-white/10 bg-white/5" aria-label="Filter by quality">
              <SelectValue placeholder="Any quality" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectLabel className="font-mono text-[10px] tracking-widest">QUALITY</SelectLabel>
                <SelectItem value="all">Any quality</SelectItem>
                <SelectItem value="4k">4K</SelectItem>
                <SelectItem value="1080p">1080p</SelectItem>
                <SelectItem value="720p">720p</SelectItem>
                <SelectItem value="sd">SD</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>

          {/* sort */}
          <Select value={params.sort || "relevance"} onValueChange={(v) => setParams({ sort: v })}>
            <SelectTrigger className="h-10 w-[150px] rounded-full border-white/10 bg-white/5" aria-label="Sort order">
              <SlidersHorizontal className="h-3.5 w-3.5 text-muted-foreground" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="relevance">Top ranked</SelectItem>
              <SelectItem value="name">A → Z</SelectItem>
              <SelectItem value="shuffle">Shuffle</SelectItem>
            </SelectContent>
          </Select>

          {/* verified toggle */}
          <button
            onClick={() => setParams({ verified: !params.verified })}
            aria-pressed={params.verified}
            className={cn(
              "flex h-10 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition-all",
              params.verified
                ? "border-amber-400/40 bg-amber-400/15 text-amber-300"
                : "border-white/10 bg-white/5 text-muted-foreground hover:text-foreground"
            )}
          >
            ✓ Verified only
          </button>
        </div>

        {/* category chips */}
        <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto pb-0.5">
          <Chip active={!params.category} onClick={() => setParams({ category: "" })}>
            All
          </Chip>
          {(meta?.categories ?? []).map((c) => (
            <Chip
              key={c.id}
              active={params.category === c.id}
              onClick={() => setParams({ category: params.category === c.id ? "" : c.id })}
            >
              {c.name}
              <span className="ml-1.5 font-mono text-[9px] opacity-60">{c.count}</span>
            </Chip>
          ))}
        </div>
      </div>

      {/* grid */}
      {items === null ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 md:gap-4 lg:grid-cols-5 xl:grid-cols-6">
          {Array.from({ length: 18 }).map((_, i) => (
            <div key={i}>
              <div className="shimmer aspect-video w-full rounded-xl" />
              <div className="shimmer mt-2 h-4 w-3/4 rounded" />
              <div className="shimmer mt-1.5 h-3 w-1/2 rounded" />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl glass py-24 text-center">
          <Search className="h-8 w-8 text-muted-foreground/50" />
          <p className="text-lg font-semibold">No channels on this frequency</p>
          <p className="max-w-sm text-sm text-muted-foreground">
            Try a different search term, country or category — the catalog holds
            over ten thousand channels.
          </p>
          <Button
            variant="outline"
            className="mt-2 rounded-full border-white/15"
            onClick={() => setParams({ q: "", country: "", category: "", verified: false })}
          >
            Reset filters
          </Button>
        </div>
      ) : (
        <>
          <div ref={gridRef} className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 md:gap-4 lg:grid-cols-5 xl:grid-cols-6">
            {items.map((ch) => (
              <ChannelCard key={ch.id} channel={ch} countryName={countryNames[ch.country ?? ""]} />
            ))}
          </div>
          {items.length < total && (
            <div className="mt-8 flex justify-center">
              <Button
                onClick={loadMore}
                disabled={loadingMore}
                className="rounded-full bg-gradient-to-r from-[#E5093A] to-[#C20442] px-8 text-white shadow-lg shadow-rose-950/40 transition-transform hover:scale-105"
              >
                {loadingMore ? "Scanning…" : `Load more (${(total - items.length).toLocaleString()} left)`}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex-none rounded-full border px-3.5 py-1.5 text-xs font-medium transition-all",
        active
          ? "border-transparent bg-gradient-to-r from-[#E5093A] to-[#C20442] text-white shadow-md shadow-rose-950/40"
          : "border-white/10 bg-white/4 text-muted-foreground hover:border-white/20 hover:text-foreground"
      )}
    >
      {children}
    </button>
  )
}
