"use client"

import { useEffect } from "react"
import { Navbar } from "@/components/tv/navbar"
import { Footer } from "@/components/tv/footer"
import { SearchPalette } from "@/components/tv/search-palette"
import { ViewHome } from "@/components/views/view-home"
import { ViewBrowse } from "@/components/views/view-browse"
import { ViewWatch } from "@/components/views/view-watch"
import { ViewFavorites } from "@/components/views/view-favorites"
import { ViewMovies } from "@/components/views/view-movies"
import { ViewSeries } from "@/components/views/view-series"
import { ViewMovie } from "@/components/views/view-movie"
import { ViewShow } from "@/components/views/view-show"
import { InfoDialogHost, openInfo } from "@/components/tv/info-dialogs"
import { AuthDialogHost } from "@/components/auth/auth-dialog"
import { openAuthDialog } from "@/lib/auth/use-auth"
import { BottomNav } from "@/components/tv/bottom-nav"
import { fetchMeta } from "@/lib/api"
import { useHashRoute } from "@/lib/router"
import { hydrateStore, useStreamPlay } from "@/lib/store"
import type { Route } from "@/lib/routes"

/**
 * The StreamPlay app shell — shared by "/" (the homepage document) and the
 * server-rendered deep-link paths (/watch/:id, /favorites, /admin/seo, …)
 * mounted via /app/[...sp]. `initialRoute` comes from the server on deep
 * links so the first client render matches SSR output (no hydration flash).
 */
export function AppShell({ initialRoute }: { initialRoute?: Route }) {
  const route = useHashRoute(initialRoute)
  const setMeta = useStreamPlay((s) => s.setMeta)
  const setSearchOpen = useStreamPlay((s) => s.setSearchOpen)

  // Admin screens moved to the Bootstrap dashboard (/admin, /admin/seo,
  // /admin/streams, /admin/iptv). Legacy SPA routes (#/admin, #/admin/seo,
  // #/iptv) and any in-app hash links hand off with a full navigation so the
  // dedicated layout — and its scoped CSS — take over. No TV-chrome admin
  // views remain; the sign-in gate lives there now.
  useEffect(() => {
    const target =
      route.name === "admin"
        ? "/admin/streams"
        : route.name === "seo"
          ? "/admin/seo"
          : route.name === "iptv"
            ? "/admin/iptv"
            : null
    if (target) {
      window.location.replace(target)
    }
  }, [route.name])

  // Header parity with the public landing pages: their Devices / notifications /
  // sign-in controls deep-link into the app via hash (/#/devices, /#/notifications,
  // /#/signin). This translates those hashes into the exact dialogs the in-app
  // navbar buttons open, so both headers behave identically.
  useEffect(() => {
    const h = window.location.hash
    if (h === "#/devices") openInfo("devices")
    else if (h === "#/notifications") openInfo("notifications")
    else if (h === "#/signin") openAuthDialog("signin")
  }, [])

  // boot: hydrate local state + load catalog metadata
  useEffect(() => {
    hydrateStore()
    fetchMeta()
      .then(setMeta)
      .catch(() => {
        /* meta is non-critical; views degrade gracefully */
      })
  }, [setMeta])

  // global shortcut: ⌘K / Ctrl+K opens the search palette
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setSearchOpen(true)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [setSearchOpen])

  return (
    <>
      <Navbar />
      <main className="flex-1">
        {route.name === "home" && <ViewHome key="home" />}
        {route.name === "browse" && <ViewBrowse key="browse" params={route.params} />}
        {route.name === "watch" && <ViewWatch key={`watch-${route.id}`} id={route.id} />}
        {route.name === "favorites" && <ViewFavorites key="favorites" />}
        {route.name === "movies" && <ViewMovies key={`movies-${route.params.q}-${route.params.cat}-${route.params.lang}-${route.params.sort}`} params={route.params} />}
        {route.name === "series" && <ViewSeries key={`series-${route.params.q}-${route.params.lang}-${route.params.sort}`} params={route.params} />}
        {route.name === "movie" && <ViewMovie key={`movie-${route.id}`} id={route.id} />}
        {route.name === "show" && <ViewShow key={`show-${route.id}-${route.play}`} id={route.id} play={route.play} />}
      </main>
      <Footer />
      <SearchPalette />
      <InfoDialogHost />
      <AuthDialogHost />
      <BottomNav />
      {/* spacer so the fixed mobile bottom bar never covers the footer */}
      <div aria-hidden className="h-[64px] md:hidden" />
    </>
  )
}
