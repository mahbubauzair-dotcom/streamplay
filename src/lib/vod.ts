"use client"

// Client-side data access for the Zeo VOD catalog (movies / series).
import type { VodEpisodeRow, VodMovieRow, VodSeriesRow } from "@/lib/zeo"

export type VodMovie = VodMovieRow
export type VodSeries = VodSeriesRow
export type VodEpisode = VodEpisodeRow

export interface VodSeriesDetail {
  series: VodSeries
  seasons: { season: number; eps: number }[]
  episodes: VodEpisode[]
}

export interface VodPage<T> {
  items: T[]
  total: number
  page: number
  limit: number
}

export interface VodMeta {
  movies: number
  series: number
  episodes: number
  cats: { name: string; count: number }[]
  langs: { code: string; count: number }[]
}

export async function fetchVodMeta(signal?: AbortSignal): Promise<VodMeta> {
  const res = await fetch("/api/zeo/meta", { signal })
  if (!res.ok) throw new Error("Failed to load VOD metadata")
  return res.json()
}

export interface FetchVodMoviesArgs {
  q?: string
  cat?: string
  lang?: string
  year?: number
  sort?: string
  page?: number
  limit?: number
  signal?: AbortSignal
}

export async function fetchVodMovies(args: FetchVodMoviesArgs): Promise<VodPage<VodMovie>> {
  const sp = new URLSearchParams()
  if (args.q) sp.set("q", args.q)
  if (args.cat) sp.set("cat", args.cat)
  if (args.lang) sp.set("lang", args.lang)
  if (args.year) sp.set("year", String(args.year))
  if (args.sort) sp.set("sort", args.sort)
  if (args.page) sp.set("page", String(args.page))
  if (args.limit) sp.set("limit", String(args.limit))
  const res = await fetch(`/api/zeo/movies?${sp.toString()}`, { signal: args.signal })
  if (!res.ok) throw new Error("Failed to load movies")
  return res.json()
}

export interface FetchVodSeriesArgs {
  q?: string
  lang?: string
  sort?: string
  page?: number
  limit?: number
  signal?: AbortSignal
}

export async function fetchVodSeries(args: FetchVodSeriesArgs): Promise<VodPage<VodSeries>> {
  const sp = new URLSearchParams()
  if (args.q) sp.set("q", args.q)
  if (args.lang) sp.set("lang", args.lang)
  if (args.sort) sp.set("sort", args.sort)
  if (args.page) sp.set("page", String(args.page))
  if (args.limit) sp.set("limit", String(args.limit))
  const res = await fetch(`/api/zeo/series?${sp.toString()}`, { signal: args.signal })
  if (!res.ok) throw new Error("Failed to load series")
  return res.json()
}

export async function fetchVodMovie(id: string | number, signal?: AbortSignal): Promise<VodMovie> {
  const res = await fetch(`/api/zeo/movie/${encodeURIComponent(String(id))}`, { signal })
  if (!res.ok) throw new Error(res.status === 404 ? "Movie not found" : "Failed to load movie")
  return res.json()
}

export async function fetchVodSeriesDetail(
  id: string | number,
  signal?: AbortSignal
): Promise<VodSeriesDetail> {
  const res = await fetch(`/api/zeo/series/${encodeURIComponent(String(id))}`, { signal })
  if (!res.ok) throw new Error(res.status === 404 ? "Series not found" : "Failed to load series")
  return res.json()
}

/** Relay URL for a VOD stream — credentials stay server-side. */
export function vodStreamUrl(kind: "movie" | "ep", id: number | string): string {
  return `/api/zeo/vod?kind=${kind}&id=${encodeURIComponent(String(id))}`
}

/** "S01 E02" style label for an episode row. */
export function episodeLabel(ep: Pick<VodEpisode, "season" | "episode" | "label">): string {
  if (ep.season > 0 && ep.episode != null) {
    return `S${String(ep.season).padStart(2, "0")} · E${String(ep.episode).padStart(2, "0")}`
  }
  return ep.label ? ep.label : `E${ep.episode ?? "?"}`
}
