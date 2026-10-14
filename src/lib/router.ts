"use client"

import { useEffect, useState } from "react"
import { parseHash, parsePath, pathForRoute, type Route } from "./routes"
import { useStreamPlay } from "./store"

/**
 * Hybrid router.
 *
 * - Real paths (/watch/x, /favorites, /admin/seo, …) are first-class:
 *   navigate() uses history.pushState and deep links are server-rendered
 *   by /app/[...sp].
 * - Legacy hash deep links (#/watch/x) still work: on resolve they are
 *   upgraded in place to the clean path via history.replaceState — the
 *   address bar loses its `#` without a reload.
 * - browse/movies views intentionally stay on the hash router: /browse and
 *   /movies are owned by the public, indexed SEO pages.
 */

function resolveCurrentRoute(): Route {
  const hash = window.location.hash
  if (hash && hash !== "#") {
    const r = parseHash(hash)
    // Legacy hash deep link → upgrade to the clean path in place (no reload).
    const p = pathForRoute(r)
    if (p) {
      try {
        history.replaceState(null, "", p)
      } catch {
        /* ignore — route still resolves below */
      }
    }
    return r
  }
  return parsePath(window.location.pathname, window.location.search) ?? { name: "home" }
}

/** Subscribe to app routing (paths + hash) with a tiny SSR-safe router. */
export function useHashRoute(initial?: Route): Route {
  const setRoute = useStreamPlay((s) => s.setRoute)
  const [route, setLocal] = useState<Route>(() => initial ?? (typeof window === "undefined" ? { name: "home" } : resolveCurrentRoute()))

  useEffect(() => {
    const onChange = () => {
      const r = resolveCurrentRoute()
      setLocal(r)
      setRoute(r)
      if (r.name !== "watch") {
        window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior })
      }
    }
    window.addEventListener("hashchange", onChange)
    window.addEventListener("popstate", onChange)
    window.addEventListener("sp:navigate", onChange)
    // sync initial (also upgrades a legacy hash URL on first paint)
    onChange()
    return () => {
      window.removeEventListener("hashchange", onChange)
      window.removeEventListener("popstate", onChange)
      window.removeEventListener("sp:navigate", onChange)
    }
  }, [])

  return route
}

/**
 * Navigate to a route. Accepts the historical hash form ("#/watch/x") and
 * transparently uses the History API when the route has a clean path.
 */
export function navigate(hashPath: string) {
  if (typeof window === "undefined") return
  const p = pathForRoute(parseHash(hashPath))
  if (p) {
    history.pushState(null, "", p)
    window.dispatchEvent(new Event("sp:navigate"))
    return
  }
  if (window.location.hash === hashPath) {
    // re-trigger in case the same route needs refresh
    window.dispatchEvent(new HashChangeEvent("hashchange"))
  } else {
    window.location.hash = hashPath
  }
}
