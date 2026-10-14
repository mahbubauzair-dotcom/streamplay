/**
 * Pure routing core for StreamPlay — shared by the client SPA shell AND the
 * server-rendered catch-all page, so both agree on what a URL means.
 *
 * URL model (October 2026 — hybrid, `#`-free by default):
 *
 *   Real paths (server-rendered via /app/[...sp], shared/clean URLs):
 *     /watch/:id            live channel player
 *     /movie/:id            movie details
 *     /show/:id?play=:ep    show details / episode player
 *     /favorites            My List
 *     /admin  /admin/seo    operator admin + SEO panel (noindex)
 *     /admin/streams        operator streams panel (renders admin view)
 *     /admin/iptv           operator IPTV line status panel (noindex)
 *     /series               web-series browser (no public-page collision)
 *
 *   Hash views (kept intentionally — the path is owned by an indexed SEO page
 *   that must keep winning the URL on full loads):
 *     /#/browse   (public /browse/ directory page)
 *     /#/movies   (public /movies/ directory page)
 *
 *   Legacy `#/watch/x`-style deep links keep working: on boot the router
 *   rewrites them in place to the clean path via history.replaceState.
 */

export type Route =
  | { name: "home" }
  | { name: "browse"; params: BrowseQuery }
  | { name: "admin" }
  | { name: "seo" }
  | { name: "iptv" }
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

/** Parse a legacy/in-app hash URL (`#/watch/x?y`, `#/browse?…`) into a Route. */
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
  if (pathPart === "/admin/iptv") return { name: "iptv" }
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

/**
 * Parse a real pathname (location.pathname + search) into a Route.
 * Returns null for anything that is not an app view — the catch-all page
 * turns those into real 404s.
 */
export function parsePath(pathname: string, search: string): Route | null {
  const sp = new URLSearchParams(search ?? "")
  if (pathname === "/" || pathname === "") return { name: "home" }
  if (pathname === "/favorites") return { name: "favorites" }
  if (pathname === "/admin" || pathname === "/admin/streams") return { name: "admin" }
  if (pathname === "/admin/seo") return { name: "seo" }
  if (pathname === "/admin/iptv") return { name: "iptv" }
  if (pathname === "/series") {
    return {
      name: "series",
      params: {
        q: sp.get("q") ?? "",
        lang: sp.get("lang") ?? "",
        sort: sp.get("sort") ?? "az",
      },
    }
  }
  if (pathname.startsWith("/watch/")) {
    const id = decodeURIComponent(pathname.slice("/watch/".length))
    if (id) return { name: "watch", id }
  }
  if (pathname.startsWith("/movie/")) {
    const id = decodeURIComponent(pathname.slice("/movie/".length))
    if (id) return { name: "movie", id }
  }
  if (pathname.startsWith("/show/")) {
    const id = decodeURIComponent(pathname.slice("/show/".length))
    if (id) return { name: "show", id, play: sp.get("play") ?? "" }
  }
  return null
}

/**
 * Clean path for a route — or null when the route must stay on the hash
 * router (browse/movies: their paths belong to the public SEO pages) or is
 * already the "/" document.
 */
export function pathForRoute(r: Route): string | null {
  switch (r.name) {
    case "watch":
      return `/watch/${encodeURIComponent(r.id)}`
    case "favorites":
      return "/favorites"
    case "movie":
      return `/movie/${encodeURIComponent(r.id)}`
    case "show": {
      const qs = r.play ? `?play=${encodeURIComponent(r.play)}` : ""
      return `/show/${encodeURIComponent(r.id)}${qs}`
    }
    case "admin":
      return "/admin"
    case "seo":
      return "/admin/seo"
    case "iptv":
      return "/admin/iptv"
    case "series": {
      const qs = new URLSearchParams()
      if (r.params.q) qs.set("q", r.params.q)
      if (r.params.lang) qs.set("lang", r.params.lang)
      if (r.params.sort && r.params.sort !== "az") qs.set("sort", r.params.sort)
      return `/series${qs.toString() ? `?${qs.toString()}` : ""}`
    }
    default:
      return null
  }
}

/**
 * Server-side guard for the catch-all page: the only path shapes that may
 * boot the SPA. Everything else gets a genuine 404 (never a soft-200 shell).
 */
export function matchAppPath(pathname: string): boolean {
  if (
    pathname === "/favorites" ||
    pathname === "/admin" ||
    pathname === "/admin/seo" ||
    pathname === "/admin/streams" ||
    pathname === "/admin/iptv" ||
    pathname === "/series"
  ) {
    return true
  }
  return /^\/(watch|movie|show)\/[^/]+/.test(pathname)
}
