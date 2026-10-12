"use client"

import { useEffect, useState } from "react"
import { fetchChannels } from "@/lib/api"
import { useStreamPlay } from "@/lib/store"
import type { BrowseParams, ChannelListItem } from "@/lib/types"

/** Country + category name lookup maps derived from catalog meta. */
export function useCatalogLookups() {
  const meta = useStreamPlay((s) => s.meta)
  const countryNames: Record<string, string> = {}
  const categoryNames: Record<string, string> = {}
  if (meta) {
    for (const c of meta.countries) countryNames[c.code] = c.name
    for (const c of meta.categories) categoryNames[c.id] = c.name
  }
  const getCountryName = (code: string | null | undefined) =>
    code ? (countryNames[code] ?? code) : "International"
  return { meta, countryNames, categoryNames, getCountryName }
}

/** Fetch one rail of channels; returns null while loading. Rails use the
 *  localStorage SWR cache so revisited rails paint instantly. */
export function useRail(params: BrowseParams, deps: unknown[] = []): ChannelListItem[] | null {
  const [items, setItems] = useState<ChannelListItem[] | null>(null)
  useEffect(() => {
    const ac = new AbortController()
    fetchChannels({ ...params, signal: ac.signal, swr: true })
      .then((page) => setItems(page.items))
      .catch(() => {})
    return () => ac.abort()
  }, deps)
  return items
}

/** Fetch a list of specific channels by id (favorites, recents, featured). */
export function useChannelList(ids: string[]): ChannelListItem[] | null {
  const [data, setData] = useState<{ for: string; items: ChannelListItem[] } | null>(null)
  const key = ids.join(",")
  useEffect(() => {
    if (!key) return
    const ac = new AbortController()
    fetch(`/api/catalog/channels?ids=${key}`, { signal: ac.signal })
      .then((r) => r.json())
      .then((d: { items: ChannelListItem[] }) => setData({ for: key, items: d.items }))
      .catch(() => {})
    return () => ac.abort()
  }, [key])
  // derived: empty when no ids, stale-guarded otherwise
  if (!key) return []
  return data && data.for === key ? data.items : null
}
