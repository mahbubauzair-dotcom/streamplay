"use client"

import type { BrowseParams, CatalogMeta, ChannelFull, ChannelListItem, ChannelPage } from "./types"

const jsonHeaders = { "Content-Type": "application/json" }

export async function fetchMeta(): Promise<CatalogMeta> {
  const res = await fetch("/api/catalog/meta", { cache: "force-cache" })
  if (!res.ok) throw new Error("Failed to load catalog metadata")
  return res.json()
}

export interface FetchChannelsArgs extends BrowseParams {
  signal?: AbortSignal
}

export async function fetchChannels(args: FetchChannelsArgs): Promise<ChannelPage> {
  const sp = new URLSearchParams()
  if (args.q) sp.set("q", args.q)
  if (args.country) sp.set("country", args.country)
  if (args.category) sp.set("category", args.category)
  if (args.sort && args.sort !== "relevance") sp.set("sort", args.sort)
  if (args.verified) sp.set("verified", "1")
  if (args.page) sp.set("page", String(args.page))
  if (args.limit) sp.set("limit", String(args.limit))
  const res = await fetch(`/api/catalog/channels?${sp.toString()}`, {
    signal: args.signal,
  })
  if (!res.ok) throw new Error("Failed to load channels")
  return res.json()
}

export async function fetchChannelsByIds(ids: string[], signal?: AbortSignal): Promise<ChannelListItem[]> {
  if (ids.length === 0) return []
  const res = await fetch(`/api/catalog/channels?ids=${ids.slice(0, 120).map(encodeURIComponent).join(",")}`, {
    signal,
  })
  if (!res.ok) throw new Error("Failed to load channels")
  const data = (await res.json()) as { items: ChannelListItem[] }
  // preserve caller order
  const map = new Map(data.items.map((c) => [c.id, c]))
  return ids.map((id) => map.get(id)).filter((c): c is ChannelListItem => Boolean(c))
}

export async function fetchChannel(id: string, signal?: AbortSignal): Promise<ChannelFull> {
  const res = await fetch(`/api/catalog/channel/${encodeURIComponent(id)}`, { signal })
  if (!res.ok) throw new Error(res.status === 404 ? "Channel not found" : "Failed to load channel")
  return res.json()
}
