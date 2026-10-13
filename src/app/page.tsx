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
import { ViewAdmin } from "@/components/views/view-admin"
import { ViewSeo } from "@/components/views/view-seo"
import { InfoDialogHost } from "@/components/tv/info-dialogs"
import { BottomNav } from "@/components/tv/bottom-nav"
import { fetchMeta } from "@/lib/api"
import { useHashRoute } from "@/lib/router"
import { hydrateStore, useStreamPlay } from "@/lib/store"
import { absoluteUrl } from "@/lib/seo/site"

export default function Home() {
  const route = useHashRoute()
  const setMeta = useStreamPlay((s) => s.setMeta)
  const setSearchOpen = useStreamPlay((s) => s.setSearchOpen)

  // Private screens (operator/SEO admin) rendered inside the SPA shell must
  // never be indexable. Hash views share the "/" document, so the only honest
  // mechanism available client-side is a dynamic robots meta tag (best-effort
  // for JS-rendering crawlers; server auth on the underlying APIs is the real
  // protection and is unchanged).
  useEffect(() => {
    const isAdminView = route.name === "admin" || route.name === "seo"
    const id = "sp-view-robots"
    let el = document.getElementById(id) as HTMLMetaElement | null
    if (isAdminView) {
      if (!el) {
        el = document.createElement("meta")
        el.id = id
        el.name = "robots"
        document.head.appendChild(el)
      }
      el.content = "noindex, nofollow"
    } else if (el) {
      el.remove()
    }
  }, [route.name])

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
      {/* Canonical for the "/" document (all hash views share it). Rendered
          here — not in the root layout — so public SEO pages under /movies/,
          /webseries/, /live-tv/ and /browse/ emit exactly ONE canonical
          (their own). Rendered explicitly because Next's metadata normalizer
          strips the trailing slash from the bare-origin URL, breaking the
          required "https://stream.playbeatdigital.store/" form. React hoists
          it into <head>, including during SSR. */}
      <link rel="canonical" href={absoluteUrl("/")} />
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
        {route.name === "admin" && <ViewAdmin key="admin" />}
        {route.name === "seo" && <ViewSeo key="seo" />}
      </main>
      <Footer />
      <SearchPalette />
      <InfoDialogHost />
      <BottomNav />
      {/* spacer so the fixed mobile bottom bar never covers the footer */}
      <div aria-hidden className="h-[64px] md:hidden" />
    </>
  )
}
