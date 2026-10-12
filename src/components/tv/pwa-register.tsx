"use client"

import { useEffect } from "react"

/**
 * Registers the StreamPlay service worker exactly once.
 * HTTPS-only in production (localhost allowed for development testing).
 */
export function PwaRegister() {
  useEffect(() => {
    if (typeof window === "undefined") return
    const secure = window.location.protocol === "https:"
    const local = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
    if (!("serviceWorker" in navigator) || (!secure && !local)) return

    const onLoad = () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Registration failure must never break the app — SW is optional here.
      })
    }
    if (document.readyState === "complete") onLoad()
    else window.addEventListener("load", onLoad, { once: true })
    return () => window.removeEventListener("load", onLoad)
  }, [])

  return null
}
