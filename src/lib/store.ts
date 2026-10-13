"use client"

import { create } from "zustand"
import type { CatalogMeta } from "./types"

// ---------- hash router ----------

export type Route =
  | { name: "home" }
  | { name: "browse"; params: BrowseQuery }
  | { name: "admin" }
  | { name: "seo" }
  | { name: "watch"; id: string }
  | { name: "favorites" }
  | { name: "movies"; params: MoviesQuery }
  | { name: "series"; params: SeriesQuery }
  | { name: "movie"; id: string }
  | { name: "show"; id: string; play: string }

export interface BrowseQuery {
  q: string
  country: string
  category: string
  lang: string
  quality: string
  sort: string
  verified: boolean
}

export interface MoviesQuery {
  q: string
  cat: string
  lang: string
  sort: string
}

export interface SeriesQuery {
  q: string
  lang: string
  sort: string
}

export function parseHash(hash: string): Route {
  const h = hash.replace(/^#/, "")
  const [pathPart, queryPart] = h.split("?")
  const sp = new URLSearchParams(queryPart ?? "")
  if (pathPart.startsWith("/watch/")) {
    const id = decodeURIComponent(pathPart.slice("/watch/".length))
    if (id) return { name: "watch", id }
  }
  if (pathPart === "/browse") {
    return {
      name: "browse",
      params: {
        q: sp.get("q") ?? "",
        country: sp.get("country") ?? "",
        category: sp.get("category") ?? "",
        lang: sp.get("lang") ?? "",
        quality: sp.get("quality") ?? "",
        sort: sp.get("sort") ?? "relevance",
        verified: sp.get("verified") === "1",
      },
    }
  }
  if (pathPart === "/favorites") return { name: "favorites" }
  if (pathPart === "/admin/streams" || pathPart === "/admin") return { name: "admin" }
  if (pathPart === "/admin/seo") return { name: "seo" }
  if (pathPart === "/movies") {
    return {
      name: "movies",
      params: {
        q: sp.get("q") ?? "",
        cat: sp.get("cat") ?? "",
        lang: sp.get("lang") ?? "",
        sort: sp.get("sort") ?? "newest",
      },
    }
  }
  if (pathPart === "/series") {
    return {
      name: "series",
      params: {
        q: sp.get("q") ?? "",
        lang: sp.get("lang") ?? "",
        sort: sp.get("sort") ?? "az",
      },
    }
  }
  if (pathPart.startsWith("/movie/")) {
    const id = decodeURIComponent(pathPart.slice("/movie/".length))
    if (id) return { name: "movie", id }
  }
  if (pathPart.startsWith("/show/")) {
    const id = decodeURIComponent(pathPart.slice("/show/".length))
    if (id) return { name: "show", id, play: sp.get("play") ?? "" }
  }
  return { name: "home" }
}

export function hrefFor(route: string): string {
  return `#${route}`
}

// ---------- store ----------

interface RecentEntry {
  id: string
  ts: number
}

interface StreamPlayState {
  route: Route
  setRoute: (r: Route) => void

  meta: CatalogMeta | null
  setMeta: (m: CatalogMeta) => void

  favs: string[]
  toggleFav: (id: string) => void
  isFav: (id: string) => boolean

  recents: RecentEntry[]
  addRecent: (id: string) => void

  vodProgress: Record<string, VodProgressEntry>
  setVodProgress: (key: string, entry: VodProgressEntry) => void
  removeVodProgress: (key: string) => void

  searchOpen: boolean
  setSearchOpen: (open: boolean) => void

  hydrated: boolean
}

export interface VodProgressEntry {
  pos: number
  dur: number
  ts: number
  title: string
  sub: string
  logo: string
  kind: "movie" | "episode"
  href: string
}

const FAVS_KEY = "streamplay:favs"
const RECENTS_KEY = "streamplay:recents"
const VOD_PROGRESS_KEY = "streamplay:vod-progress"
const VOD_PROGRESS_MAX = 120
// Legacy keys from the pre-rebrand build — read once so users keep their data.
const LEGACY_FAVS_KEY = "orbit:favs"
const LEGACY_RECENTS_KEY = "orbit:recents"

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback
  try {
    const raw = window.localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

export const useStreamPlay = create<StreamPlayState>((set, get) => ({
  route: { name: "home" },
  setRoute: (r) => set({ route: r }),

  meta: null,
  setMeta: (m) => set({ meta: m }),

  favs: [],
  isFav: (id) => get().favs.includes(id),
  toggleFav: (id) =>
    set((s) => {
      const next = s.favs.includes(id)
        ? s.favs.filter((f) => f !== id)
        : [id, ...s.favs]
      try {
        window.localStorage.setItem(FAVS_KEY, JSON.stringify(next))
      } catch {
        /* storage full / private mode */
      }
      return { favs: next }
    }),

  recents: [],
  addRecent: (id) =>
    set((s) => {
      const next = [{ id, ts: Date.now() }, ...s.recents.filter((r) => r.id !== id)].slice(0, 24)
      try {
        window.localStorage.setItem(RECENTS_KEY, JSON.stringify(next))
      } catch {
        /* ignore */
      }
      return { recents: next }
    }),

  vodProgress: {},
  setVodProgress: (key, entry) =>
    set((s) => {
      const prev = s.vodProgress[key]
      // skip redundant writes (same position) — keeps render churn down
      if (prev && Math.abs(prev.pos - entry.pos) < 1 && Math.abs(prev.dur - entry.dur) < 1) {
        return s
      }
      const next = { ...s.vodProgress, [key]: entry }
      // prune oldest beyond the cap
      const keys = Object.keys(next)
      if (keys.length > VOD_PROGRESS_MAX) {
        keys
          .sort((a, b) => next[a].ts - next[b].ts)
          .slice(0, keys.length - VOD_PROGRESS_MAX)
          .forEach((k) => delete next[k])
      }
      try {
        window.localStorage.setItem(VOD_PROGRESS_KEY, JSON.stringify(next))
      } catch {
        /* ignore */
      }
      return { vodProgress: next }
    }),
  removeVodProgress: (key) =>
    set((s) => {
      if (!s.vodProgress[key]) return s
      const next = { ...s.vodProgress }
      delete next[key]
      try {
        window.localStorage.setItem(VOD_PROGRESS_KEY, JSON.stringify(next))
      } catch {
        /* ignore */
      }
      return { vodProgress: next }
    }),

  searchOpen: false,
  setSearchOpen: (open) => set({ searchOpen: open }),

  hydrated: false,
}))

/** Load persisted state from localStorage after mount (avoids SSR mismatch). */
export function hydrateStore() {
  let favs = readJson<string[]>(FAVS_KEY, [])
  let recents = readJson<RecentEntry[]>(RECENTS_KEY, [])
  // one-time migration from the legacy "orbit:*" keys
  if (!favs.length) {
    favs = readJson<string[]>(LEGACY_FAVS_KEY, [])
    if (favs.length) {
      try {
        window.localStorage.setItem(FAVS_KEY, JSON.stringify(favs))
      } catch {
        /* ignore */
      }
    }
  }
  if (!recents.length) {
    recents = readJson<RecentEntry[]>(LEGACY_RECENTS_KEY, [])
    if (recents.length) {
      try {
        window.localStorage.setItem(RECENTS_KEY, JSON.stringify(recents))
      } catch {
        /* ignore */
      }
    }
  }
  const vodProgress = readJson<Record<string, VodProgressEntry>>(VOD_PROGRESS_KEY, {})
  useStreamPlay.setState({ favs, recents, vodProgress, hydrated: true })
}

/** Continue-watching entries, newest first, excluding essentially-finished plays. */
export function vodContinueList(): { key: string; entry: VodProgressEntry }[] {
  const progress = useStreamPlay.getState().vodProgress
  return Object.entries(progress)
    .filter(([, e]) => e.pos > 30 && e.dur > 0 && e.pos / e.dur < 0.96)
    .sort((a, b) => b[1].ts - a[1].ts)
    .map(([key, entry]) => ({ key, entry }))
}
