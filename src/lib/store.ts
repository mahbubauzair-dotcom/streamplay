"use client"

import { create } from "zustand"
import type { CatalogMeta } from "./types"

// ---------- hash router ----------

export type Route =
  | { name: "home" }
  | { name: "browse"; params: BrowseQuery }
  | { name: "watch"; id: string }
  | { name: "favorites" }

export interface BrowseQuery {
  q: string
  country: string
  category: string
  sort: string
  verified: boolean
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
        sort: sp.get("sort") ?? "relevance",
        verified: sp.get("verified") === "1",
      },
    }
  }
  if (pathPart === "/favorites") return { name: "favorites" }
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

  searchOpen: boolean
  setSearchOpen: (open: boolean) => void

  hydrated: boolean
}

const FAVS_KEY = "streamplay:favs"
const RECENTS_KEY = "streamplay:recents"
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
  useStreamPlay.setState({ favs, recents, hydrated: true })
}
