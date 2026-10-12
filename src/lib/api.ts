"use client"

import type { BrowseParams, CatalogMeta, ChannelFull, ChannelListItem, ChannelPage } from "./types"

const jsonHeaders = { "Content-Type": "application/json" }

/**
 * Offline-friendly stale-while-revalidate for first-page catalog queries:
 * if a fresh-enough snapshot exists in localStorage it renders instantly,
 * then the network result replaces it. Never rejects while a cached copy
 * exists — resilience against cold starts / flaky networks.
 */
const SWR_TTL_MS = 5 * 60 * 1000

function swrKey(kind: string, key: string) {
  return `streamplay:swr:${kind}:${key}`
}

function swrRead<T>(kind: string, key: string): T | null {
  try {
    const raw = localStorage.getItem(swrKey(kind, key))
    if (!raw) return null
    const parsed = JSON.parse(raw) as { t: number; d: T }
    return parsed.d
  } catch {
    return null
  }
}

function swrWrite(kind: string, key: string, data: unknown) {
  try {
    localStorage.setItem(swrKey(kind, key), JSON.stringify({ t: Date.now(), d: data }))
  } catch {
    /* storage full / private mode — cache is best-effort */
  }
}

function swrAge(kind: string, key: string): number {
  try {
    const raw = localStorage.getItem(swrKey(kind, key))
    if (!raw) return Infinity
    return Date.now() - (JSON.parse(raw).t as number)
  } catch {
    return Infinity
  }
}

export async function fetchMeta(): Promise<CatalogMeta> {
  const key = "meta"
  const cached = swrRead<CatalogMeta>("meta", key)
  const age = swrAge("meta", key)
  const fresh = age < SWR_TTL_MS
  if (cached && fresh) return cached
  try {
    const res = await fetch("/api/catalog/meta", { cache: "force-cache" })
    if (!res.ok) throw new Error("Failed to load catalog metadata")
    const data = (await res.json()) as CatalogMeta
    swrWrite("meta", key, data)
    return data
  } catch (e) {
    if (cached) return cached
    throw e
  }
}

export interface FetchChannelsArgs extends BrowseParams {
  signal?: AbortSignal
  /** serve an instant cached first page even before the network answers */
  swr?: boolean
}

export async function fetchChannels(args: FetchChannelsArgs): Promise<ChannelPage> {
  const sp = new URLSearchParams()
  if (args.q) sp.set("q", args.q)
  if (args.country) sp.set("country", args.country)
  if (args.category) sp.set("category", args.category)
  if (args.lang) sp.set("lang", args.lang)
  if (args.quality) sp.set("quality", args.quality)
  if (args.sort && args.sort !== "relevance") sp.set("sort", args.sort)
  if (args.verified) sp.set("verified", "1")
  if (args.page) sp.set("page", String(args.page))
  if (args.limit) sp.set("limit", String(args.limit))
  const url = `/api/catalog/channels?${sp.toString()}`

  // SWR fast path: first page of a browse/query renders from cache immediately
  const isFirstPage = !args.page || args.page === 1
  const cacheKey = sp.toString()
  const cached = args.swr && isFirstPage ? swrRead<ChannelPage>("chan", cacheKey) : null
  const age = args.swr && isFirstPage ? swrAge("chan", cacheKey) : Infinity
  if (cached && age < SWR_TTL_MS) return cached

  const res = await fetch(url, { signal: args.signal })
  if (!res.ok) {
    if (cached) return cached
    throw new Error("Failed to load channels")
  }
  const data = (await res.json()) as ChannelPage
  if (isFirstPage) swrWrite("chan", cacheKey, data)
  return data
}

export async function fetchChannelsByIds(ids: string[], signal?: AbortSignal): Promise<ChannelListItem[]> {
  if (ids.length === 0) return []
  const key = ids.slice(0, 120).join(",")
  const cached = swrRead<ChannelListItem[]>("chanids", key)
  if (cached && swrAge("chanids", key) < SWR_TTL_MS) return cached
  const res = await fetch(`/api/catalog/channels?ids=${ids.slice(0, 120).map(encodeURIComponent).join(",")}`, {
    signal,
  })
  if (!res.ok) {
    if (cached) return cached
    throw new Error("Failed to load channels")
  }
  const data = (await res.json()) as { items: ChannelListItem[] }
  // preserve caller order
  const map = new Map(data.items.map((c) => [c.id, c]))
  const out = ids.map((id) => map.get(id)).filter((c): c is ChannelListItem => Boolean(c))
  swrWrite("chanids", key, out)
  return out
}

export async function fetchChannel(id: string, signal?: AbortSignal): Promise<ChannelFull> {
  const res = await fetch(`/api/catalog/channel/${encodeURIComponent(id)}`, { signal })
  if (!res.ok) throw new Error(res.status === 404 ? "Channel not found" : "Failed to load channel")
  return res.json()
}
