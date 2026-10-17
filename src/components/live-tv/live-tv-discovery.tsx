"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { LiveTvCategoryFilters } from "@/components/live-tv/live-tv-category-filters"
import { LiveTvChannelCard } from "@/components/live-tv/live-tv-channel-card"
import { LiveTvCountrySidebar } from "@/components/live-tv/live-tv-country-sidebar"
import { LiveTvFeaturedRail } from "@/components/live-tv/live-tv-featured-rail"
import { LiveTvMobileFilters } from "@/components/live-tv/live-tv-mobile-filters"
import { facetLabels, LiveTvToolbar, type LiveTvSort } from "@/components/live-tv/live-tv-toolbar"
import { LiveTvEmptyState, LiveTvErrorState, LiveTvLoadingState } from "@/components/live-tv/live-tv-states"
import { hydrateStore } from "@/lib/store"
import { countryName, normalizeCountryCode } from "@/lib/country-names"
import type { ChannelListItem } from "@/lib/types"
import type { LiveTvFacets } from "@/lib/live-tv-types"

/**
 * LiveTvDiscovery — the interactive island behind the /live-tv/ premium
 * discovery page.
 *
 * Data: the EXISTING catalog API (/api/catalog/channels) restricted to the
 * eligible verified pool (`eligible=1`) — the same pool the SEO directory
 * publishes. No new data source, no fake content: loading / empty / error
 * states are always honest.
 *
 * URL: `?category=<key>&country=<code>` (e.g. /live-tv/?category=news&country=PK)
 * is the source of truth for shareable filter state. Filter clicks use
 * history.pushState (no page reload); browser back/forward is handled via
 * popstate. Search text and sort are session state, not URLs — keeping the
 * indexable URL surface clean (all variants canonicalize to /live-tv/).
 */

const ALL = "all"

function readFiltersFromUrl(): { category: string; country: string } {
  const sp = new URLSearchParams(window.location.search)
  return { category: sp.get("category") ?? "", country: sp.get("country") ?? "" }
}

export function LiveTvDiscovery({
  facets,
  initialItems,
  initialTotal,
  pageSize,
}: {
  facets: LiveTvFacets
  initialItems: ChannelListItem[]
  initialTotal: number
  pageSize: number
}) {
  const [category, setCategory] = useState(ALL)
  const [country, setCountry] = useState(ALL)
  const [searchInput, setSearchInput] = useState("")
  const [query, setQuery] = useState("")
  const [sort, setSort] = useState<LiveTvSort>("relevance")

  const [items, setItems] = useState<ChannelListItem[]>(initialItems)
  const [total, setTotal] = useState(initialTotal)
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState(false)
  const [reloadNonce, setReloadNonce] = useState(0)
  const [drawerOpen, setDrawerOpen] = useState(false)

  // favorites store + initial URL state (post-mount; avoids SSR mismatch)
  useEffect(() => {
    hydrateStore()
    const { category: c, country: co } = readFiltersFromUrl()
    const cat = c && facets.categories.some((x) => x.key === c) ? c : ALL
    const code = co ? normalizeCountryCode(co) : ""
    const ctry = code && (code === "INT" || facets.countries.some((x) => x.code === code)) ? code : ALL
    if (cat !== ALL) setCategory(cat)
    if (ctry !== ALL) setCountry(ctry)
  }, [])

  // debounce committed search query from the toolbar input
  useEffect(() => {
    const t = setTimeout(() => setQuery(searchInput.trim()), searchInput ? 300 : 0)
    return () => clearTimeout(t)
  }, [searchInput])

  const pushUrl = useCallback((cat: string, ctry: string) => {
    const url = new URL(window.location.href)
    if (cat === ALL) url.searchParams.delete("category")
    else url.searchParams.set("category", cat)
    if (ctry === ALL) url.searchParams.delete("country")
    else url.searchParams.set("country", ctry)
    window.history.pushState({}, "", url)
  }, [])

  // page-1 fetch whenever the committed filter state changes
  const firstRun = useRef(true)
  useEffect(() => {
    if (firstRun.current) {
      // server already delivered page 1 for the default (unfiltered) state
      firstRun.current = false
      return
    }
    const ac = new AbortController()
    const sp = new URLSearchParams({
      eligible: "1",
      sort,
      page: "1",
      limit: String(pageSize),
    })
    if (category !== ALL) sp.set("category", category)
    if (country !== ALL) sp.set("country", country)
    if (query) sp.set("q", query)
    setLoading(true)
    setError(false)
    fetch(`/api/catalog/channels?${sp.toString()}`, { signal: ac.signal })
      .then((r) => {
        if (!r.ok) throw new Error(`catalog request failed: ${r.status}`)
        return r.json() as Promise<{ items: ChannelListItem[]; total: number }>
      })
      .then((d) => {
        setItems(d.items)
        setTotal(d.total)
        setLoading(false)
      })
      .catch((err) => {
        if (err.name === "AbortError") return
        setError(true)
        setLoading(false)
      })
    return () => ac.abort()
  }, [category, country, query, sort, reloadNonce, pageSize])

  // browser back/forward → adopt URL filters (no push)
  useEffect(() => {
    const onPop = () => {
      const { category: c, country: co } = readFiltersFromUrl()
      const cat = c && facets.categories.some((x) => x.key === c) ? c : ALL
      const code = co ? normalizeCountryCode(co) : ""
      const ctry = code && (code === "INT" || facets.countries.some((x) => x.code === code)) ? code : ALL
      setCategory(cat)
      setCountry(ctry)
    }
    window.addEventListener("popstate", onPop)
    return () => window.removeEventListener("popstate", onPop)
  }, [])

  const selectCategory = (key: string) => {
    if (key === category) return
    setCategory(key)
    pushUrl(key, country)
  }
  const selectCountry = (code: string) => {
    if (code === country) return
    setCountry(code)
    pushUrl(category, code)
  }
  const clearAll = () => {
    setCategory(ALL)
    setCountry(ALL)
    setSearchInput("")
    setQuery("")
    pushUrl(ALL, ALL)
  }

  const loadMore = () => {
    if (loadingMore || loading) return
    const page = Math.floor(items.length / pageSize) + 1
    const ac = new AbortController()
    const sp = new URLSearchParams({
      eligible: "1",
      sort,
      page: String(page),
      limit: String(pageSize),
    })
    if (category !== ALL) sp.set("category", category)
    if (country !== ALL) sp.set("country", country)
    if (query) sp.set("q", query)
    setLoadingMore(true)
    fetch(`/api/catalog/channels?${sp.toString()}`, { signal: ac.signal })
      .then((r) => {
        if (!r.ok) throw new Error(`catalog request failed: ${r.status}`)
        return r.json() as Promise<{ items: ChannelListItem[]; total: number }>
      })
      .then((d) => {
        setItems((prev) => [...prev, ...d.items])
        setTotal(d.total)
        setLoadingMore(false)
      })
      .catch(() => setLoadingMore(false))
  }

  const filtered = category !== ALL || country !== ALL || query !== ""
  const showFeatured = !filtered
  const labels = facetLabels(category, country)
  const activeCountryName = country !== ALL ? countryName(country === "INT" ? null : country) : null
  const activeCategoryLabel = category !== ALL ? (facets.categories.find((c) => c.key === category)?.label ?? null) : null
  const chipsCategory = labels.categoryLabel
  const chipsCountry = activeCountryName
  const hasMore = items.length < total

  return (
    <>
      <div className="mt-7 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0">
          {/* category chips */}
          <div id="categories" className="scroll-mt-24">
            <LiveTvCategoryFilters
              categories={facets.categories}
              total={facets.totalChannels}
              active={category}
              onSelect={selectCategory}
              loading={loading}
            />
          </div>

          {showFeatured && facets.featured.length > 0 && (
            <LiveTvFeaturedRail channels={facets.featured} />
          )}

          {/* all channels panel */}
          <section id="all-channels" aria-label="All channels" className="mt-7 scroll-mt-24">
            <div className="mb-3 flex items-center gap-2.5">
              <span aria-hidden className="h-[21px] w-1 rounded-full bg-[#E5093A]" />
              <h2 className="text-[17px] font-bold tracking-[-0.02em] text-[#F7F7F8]">
                {filtered ? "Filtered channels" : "All Channels"}
              </h2>
            </div>

            <LiveTvToolbar
              searchInput={searchInput}
              onSearchInput={setSearchInput}
              sort={sort}
              onSort={setSort}
              total={total}
              poolTotal={facets.totalChannels}
              filtered={filtered}
              activeCategory={chipsCategory}
              activeCountry={chipsCountry}
              onRemoveCategory={() => selectCategory(ALL)}
              onRemoveCountry={() => selectCountry(ALL)}
              onClearAll={clearAll}
              onOpenFilters={() => setDrawerOpen(true)}
            />

            {error ? (
              <LiveTvErrorState onRetry={() => setReloadNonce((n) => n + 1)} />
            ) : !loading && items.length === 0 ? (
              <LiveTvEmptyState onClear={clearAll} hasFilters={filtered} />
            ) : loading ? (
              <LiveTvLoadingState count={pageSize > 12 ? 12 : pageSize} />
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                  {items.map((ch) => (
                    <LiveTvChannelCard key={ch.id} channel={ch} />
                  ))}
                </div>
                {hasMore && (
                  <div className="mt-6 text-center">
                    <button
                      type="button"
                      onClick={loadMore}
                      disabled={loadingMore}
                      className="inline-flex items-center gap-2 rounded-xl border border-white/12 bg-[#0D1520]/80 px-6 py-3 text-xs font-bold text-[#C6CBD4] transition-colors hover:border-[#E5093A]/50 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5093A] disabled:opacity-60"
                    >
                      {loadingMore
                        ? "Loading…"
                        : `Load more channels (${items.length.toLocaleString("en-US")} of ${total.toLocaleString("en-US")})`}
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        </div>

        {/* desktop country sidebar */}
        <div className="hidden lg:block">
          <LiveTvCountrySidebar
            countries={facets.countries}
            total={facets.totalChannels}
            activeCountry={country}
            activeCategoryLabel={activeCategoryLabel}
            onSelectCountry={selectCountry}
            onClear={clearAll}
            hasFilters={filtered}
          />
        </div>
      </div>

      {/* mobile filter drawer (below lg) */}
      <LiveTvMobileFilters
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        categories={facets.categories}
        countries={facets.countries}
        total={facets.totalChannels}
        activeCategory={category}
        activeCountry={country}
        onSelectCategory={(k) => {
          selectCategory(k)
        }}
        onSelectCountry={(c) => {
          selectCountry(c)
          setDrawerOpen(false)
        }}
        onClear={() => {
          clearAll()
        }}
      />
    </>
  )
}
