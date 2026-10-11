"use client"

import { useEffect, useState } from "react"
import { parseHash, useStreamPlay, type Route } from "./store"

/** Subscribe to hash-based routing with a tiny SSR-safe router. */
export function useHashRoute(): Route {
  const setRoute = useStreamPlay((s) => s.setRoute)
  const [route, setLocal] = useState<Route>(() =>
    typeof window === "undefined" ? { name: "home" } : parseHash(window.location.hash)
  )

  useEffect(() => {
    const onChange = () => {
      const r = parseHash(window.location.hash)
      setLocal(r)
      setRoute(r)
      if (r.name !== "watch") {
        window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior })
      }
    }
    window.addEventListener("hashchange", onChange)
    // sync initial
    onChange()
    return () => window.removeEventListener("hashchange", onChange)
  }, [])

  return route
}

export function navigate(hashPath: string) {
  if (typeof window === "undefined") return
  if (window.location.hash === hashPath) {
    // re-trigger in case the same route needs refresh
    window.dispatchEvent(new HashChangeEvent("hashchange"))
  } else {
    window.location.hash = hashPath
  }
}
