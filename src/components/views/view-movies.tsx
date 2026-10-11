"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Clapperboard, Loader2, Search, SlidersHorizontal, X } from "lucide-react"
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
import { fetchVodMeta, fetchVodMovies } from "@/lib/vod"
import { useStreamPlay, type MoviesQuery } from "@/lib/store"
import { formatCount } from "@/lib/visuals"
import type { VodMeta, VodMovie } from "@/lib/vod"

const PAGE_SIZE = 48

const SORTS = [
  { value: "newest", label: "Newest first" },
  { value: "az", label: "A–Z" },
  { value: "za", label: "Z–A" },
  { value: "oldest", label: "Oldest first" },
]

export function ViewMovies({ params }: { params: MoviesQuery }) {
  const [items, setItems] = useState<VodMovie[] | null>(null)
  const [total, setTotal] = useState(0)
  const [loadingMore, setLoadingMore] = useState(false)
  const [searchInput, setSearchInput] = useState(params.q)
  const [vodMeta, setVodMeta] = useState<VodMeta | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  // keep local input in sync when the route changes externally
  useEffect(() => setSearchInput(params.q), [params.q])

  // debounced sync of search input into the hash
  useEffect(() => {
    const t = setTimeout(() => {
      if (searchInput !== params.q) setParams({ q: searchInput }, "replace")
    }, 400)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput])

  const setParams = useCallback(
    (patch: Partial<MoviesQuery>, mode: "replace" | "push" = "push") => {
      const next: MoviesQuery = { ...params, ...patch }
      const sp = new URLSearchParams()
      if (next.q) sp.set("q", next.q)
      if (next.cat) sp.set("cat", next.cat)
      if (next.lang) sp.set("lang", next.lang)
      if (next.sort && next.sort !== "newest") sp.set("sort", next.sort)
      const qs = sp.toString()
      const hash = `#/movies${qs ? `?${qs}` : ""}`
      if (mode === "replace") {
        history.replaceState(null, "", hash)
        window.dispatchEvent(new HashChangeEvent("hashchange"))
      } else {
        location.hash = hash
      }
    },
    [params]
  )

  // category / language facets (loaded once per mount)
  useEffect(() => {
    const ac = new AbortController()
    fetchVodMeta(ac.signal)
      .then(setVodMeta)
      .catch(() => {})
    return () => ac.abort()
  }, [])

  // main data fetch
  useEffect(() => {
    abortRef.current?.abort()
    const ac = new AbortController()
    abortRef.current = ac
    setItems(null)
    fetchVodMovies({
      q: params.q || undefined,
      cat: params.cat || undefined,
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
  }, [params.q, params.cat, params.lang, params.sort])

  const loadMore = async () => {
    if (!items) return
    setLoadingMore(true)
    try {
      const page = await fetchVodMovies({
        q: params.q || undefined,
        cat: params.cat || undefined,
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

  const hasFilters = Boolean(params.q || params.cat || params.lang)

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 pb-14 pt-24 md:px-8">
      {/* header */}
      <div className="rise-in flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight md:text-3xl">
            <Clapperboard className="h-7 w-7 text-rose-400" /> Movies
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {vodMeta
              ? `${formatCount(vodMeta.movies)} films on demand · ${vodMeta.cats.length} collections · updated daily from the Zeo library`
              : "On-demand films streamed through the secure relay"}
          </p>
        </div>
      </div>

      <VodContinueRail />

      {/* controls */}
      <div className="rise-in flex flex-wrap items-center gap-2">
        <div className="relative min-w-[180px] flex-1 md:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search movies…"
            className="pl-9"
            aria-label="Search movies"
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

        <Select value={params.cat || "all"} onValueChange={(v) => setParams({ cat: v === "all" ? "" : v })}>
          <SelectTrigger className="w-[190px]" aria-label="Category">
            <SlidersHorizontal className="h-3.5 w-3.5 text-muted-foreground" />
            <SelectValue placeholder="Category" />
          </SelectTrigger>
          <SelectContent className="max-h-80 elegant-scroll">
            <SelectItem value="all">All categories</SelectItem>
            {vodMeta?.cats.map((c) => (
              <SelectItem key={c.name} value={c.name}>
                {c.name} <span className="ml-1 font-mono text-[10px] text-muted-foreground">{formatCount(c.count)}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={params.lang || "all"} onValueChange={(v) => setParams({ lang: v === "all" ? "" : v })}>
          <SelectTrigger className="w-[120px]" aria-label="Language">
            <SelectValue placeholder="Language" />
          </SelectTrigger>
          <SelectContent className="max-h-80 elegant-scroll">
            <SelectItem value="all">All languages</SelectItem>
            {(vodMeta?.langs ?? []).slice(0, 40).map((l) => (
              <SelectItem key={l.code} value={l.code}>
                {l.code} <span className="ml-1 font-mono text-[10px] text-muted-foreground">{formatCount(l.count)}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={params.sort || "newest"} onValueChange={(v) => setParams({ sort: v })}>
          <SelectTrigger className="w-[150px]" aria-label="Sort order">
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
          {items ? `${formatCount(total)} titles` : ""}
        </span>
      </div>

      {/* grid */}
      {items === null ? (
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
          {Array.from({ length: PAGE_SIZE }).map((_, i) => (
            <div key={i} className="shimmer aspect-[2/3] rounded-xl" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl glass py-20 text-center">
          <Clapperboard className="h-9 w-9 text-muted-foreground/50" />
          <div>
            <p className="font-semibold">No movies found</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {hasFilters ? "Try a different search, category or language." : "The VOD library appears to be empty right now."}
            </p>
          </div>
          {hasFilters && (
            <button
              onClick={() => setParams({ q: "", cat: "", lang: "" })}
              className="rounded-full bg-gradient-to-r from-[#E5093A] to-[#C20442] px-5 py-2 text-sm font-semibold text-white transition-transform hover:scale-105"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
            {items.map((m) => (
              <PosterCard
                key={m.id}
                href={`#/movie/${m.id}`}
                logo={m.logo}
                name={m.name}
                meta={[m.year, m.quality, m.lang].filter(Boolean).join(" · ")}
                badge={m.quality ?? undefined}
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
