"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Loader2, MonitorPlay, Search, X } from "lucide-react"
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
import { PosterCard, VodContinueRail } from "@/components/tv/vod-card"
import { fetchVodSeries } from "@/lib/vod"
import { useStreamPlay, type SeriesQuery } from "@/lib/store"
import { formatCount } from "@/lib/visuals"
import type { VodSeries } from "@/lib/vod"

const PAGE_SIZE = 48

const SORTS = [
  { value: "az", label: "A–Z" },
  { value: "largest", label: "Most episodes" },
  { value: "newest", label: "Newest first" },
]

export function ViewSeries({ params }: { params: SeriesQuery }) {
  const [items, setItems] = useState<VodSeries[] | null>(null)
  const [total, setTotal] = useState(0)
  const [loadingMore, setLoadingMore] = useState(false)
  const [searchInput, setSearchInput] = useState(params.q)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => setSearchInput(params.q), [params.q])

  useEffect(() => {
    const t = setTimeout(() => {
      if (searchInput !== params.q) setParams({ q: searchInput }, "replace")
    }, 400)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput])

  const setParams = useCallback(
    (patch: Partial<SeriesQuery>, mode: "replace" | "push" = "push") => {
      const next: SeriesQuery = { ...params, ...patch }
      const sp = new URLSearchParams()
      if (next.q) sp.set("q", next.q)
      if (next.lang) sp.set("lang", next.lang)
      if (next.sort && next.sort !== "az") sp.set("sort", next.sort)
      const qs = sp.toString()
      const hash = `#/series${qs ? `?${qs}` : ""}`
      if (mode === "replace") {
        history.replaceState(null, "", hash)
        window.dispatchEvent(new HashChangeEvent("hashchange"))
      } else {
        location.hash = hash
      }
    },
    [params]
  )

  useEffect(() => {
    abortRef.current?.abort()
    const ac = new AbortController()
    abortRef.current = ac
    setItems(null)
    fetchVodSeries({
      q: params.q || undefined,
      lang: params.lang || undefined,
      sort: params.sort,
      page: 1,
      limit: PAGE_SIZE,
      signal: ac.signal,
    })
      .then((page) => {
        setItems(page.items)
        setTotal(page.total)
      })
      .catch(() => {})
    return () => ac.abort()
  }, [params.q, params.lang, params.sort])

  const loadMore = async () => {
    if (!items) return
    setLoadingMore(true)
    try {
      const page = await fetchVodSeries({
        q: params.q || undefined,
        lang: params.lang || undefined,
        sort: params.sort,
        page: Math.floor(items.length / PAGE_SIZE) + 1,
        limit: PAGE_SIZE,
      })
      setItems((prev) => [...(prev ?? []), ...page.items])
    } catch {
      /* transient */
    } finally {
      setLoadingMore(false)
    }
  }

  const hasFilters = Boolean(params.q || params.lang)

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 pb-14 pt-24 md:px-8">
      <div className="rise-in flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight md:text-3xl">
            <MonitorPlay className="h-7 w-7 text-rose-400" /> Series
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Bingeable shows with full season & episode navigation — pick up any episode, we remember where you stopped.
          </p>
        </div>
      </div>

      <VodContinueRail />

      <div className="rise-in flex flex-wrap items-center gap-2">
        <div className="relative min-w-[180px] flex-1 md:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search series…"
            className="pl-9"
            aria-label="Search series"
          />
          {searchInput && (
            <button
              onClick={() => setSearchInput("")}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <Select value={params.sort || "az"} onValueChange={(v) => setParams({ sort: v })}>
          <SelectTrigger className="w-[160px]" aria-label="Sort order">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectLabel className="font-mono text-[10px] tracking-widest">SORT</SelectLabel>
              {SORTS.map((s) => (
                <SelectItem key={s.value} value={s.value}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>

        <span className="ml-auto font-mono text-[11px] text-muted-foreground">
          {items ? `${formatCount(total)} shows` : ""}
        </span>
      </div>

      {items === null ? (
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
          {Array.from({ length: PAGE_SIZE }).map((_, i) => (
            <div key={i} className="shimmer aspect-[2/3] rounded-xl" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl glass py-20 text-center">
          <MonitorPlay className="h-9 w-9 text-muted-foreground/50" />
          <div>
            <p className="font-semibold">No series found</p>
            <p className="mt-1 text-sm text-muted-foreground">Try a different search term.</p>
          </div>
          {hasFilters && (
            <button
              onClick={() => setParams({ q: "", lang: "" })}
              className="rounded-full bg-gradient-to-r from-[#E5093A] to-[#C20442] px-5 py-2 text-sm font-semibold text-white transition-transform hover:scale-105"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
            {items.map((s) => (
              <PosterCard
                key={s.id}
                href={`#/show/${s.id}`}
                logo={s.logo}
                name={s.name}
                meta={[s.year, `${formatCount(s.eps)} eps`].filter(Boolean).join(" · ")}
                badge={s.eps >= 20 ? "SERIES" : undefined}
              />
            ))}
          </div>
          {items.length < total && (
            <div className="flex justify-center pt-2">
              <button
                onClick={loadMore}
                disabled={loadingMore}
                className="flex items-center gap-2 rounded-full glass px-6 py-2.5 text-sm font-medium text-white/90 transition-all hover:bg-white/10 hover:text-white disabled:opacity-60"
              >
                {loadingMore && <Loader2 className="h-4 w-4 animate-spin" />}
                Load more · {formatCount(total - items.length)} remaining
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
