"use client"

import { useEffect, useState } from "react"
import { Clapperboard, Heart, Home, MonitorPlay, Search, Shuffle, Tv } from "lucide-react"
import { cn } from "@/lib/utils"
import { navigate, useHashRoute } from "@/lib/router"
import { useStreamPlay } from "@/lib/store"
import { InstallButton } from "@/components/tv/install-button"

const LINKS = [
  { name: "home", label: "Home", href: "#/", icon: Home },
  { name: "livetv", label: "Live TV", href: "#/browse", icon: Tv, live: true },
  { name: "movies", label: "Movies", href: "#/movies", icon: Clapperboard },
  { name: "series", label: "Series", href: "#/series", icon: MonitorPlay },
  { name: "favorites", label: "Favorites", href: "#/favorites", icon: Heart },
] as const

export function Navbar() {
  const route = useHashRoute()
  const setSearchOpen = useStreamPlay((s) => s.setSearchOpen)
  const favCount = useStreamPlay((s) => s.favs.length)
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 16)
    onScroll()
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => window.removeEventListener("scroll", onScroll)
  }, [])

  const surprise = async () => {
    try {
      const res = await fetch("/api/catalog/channels?sort=shuffle&limit=1&verified=1")
      const data = (await res.json()) as { items: { id: string }[] }
      if (data.items[0]) navigate(`#/watch/${encodeURIComponent(data.items[0].id)}`)
    } catch {
      navigate("#/browse?sort=shuffle")
    }
  }

  const activeName =
    route.name === "watch"
      ? "livetv"
      : route.name === "movie"
        ? "movies"
        : route.name === "show"
          ? "series"
          : route.name

  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-50 transition-all duration-300",
        scrolled ? "glass shadow-lg shadow-black/20" : "bg-gradient-to-b from-black/55 to-transparent"
      )}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-4 md:gap-6 md:px-8">
        <button
          onClick={() => navigate("#/")}
          className="flex items-center gap-2.5 focus-visible:outline-2 focus-visible:outline-ring"
          aria-label="StreamPlay home"
        >
          <img
            src="/brand/icon-192.png"
            alt=""
            width={32}
            height={32}
            className="h-8 w-8 flex-none rounded-[9px] shadow-md shadow-black/40"
          />
          <span className="whitespace-nowrap font-wordmark text-[19px] font-bold leading-none tracking-tight text-white">
            Stream
            <span className="bg-gradient-to-r from-[#FF4D6D] to-[#C20442] bg-clip-text text-transparent">
              Play
            </span>
          </span>
        </button>

        <nav aria-label="Primary" className="ml-2 flex items-center gap-1 md:ml-6 md:gap-2">
          {LINKS.map(({ name, label, href, icon: Icon }) => (
            <button
              key={name}
              onClick={() => navigate(href)}
              aria-current={activeName === name ? "page" : undefined}
              className={cn(
                "relative flex items-center gap-1.5 rounded-full px-3 py-2 text-sm transition-colors md:px-4",
                activeName === name
                  ? "text-white"
                  : "text-white/60 hover:text-white"
              )}
            >
              <Icon className="h-4 w-4" />
              <span className="hidden sm:inline">{label}</span>
              {name === "livetv" && (
                <span className="relative -ml-0.5 flex h-1.5 w-1.5" aria-hidden="true">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-rose-500" />
                </span>
              )}
              {name === "favorites" && favCount > 0 && (
                <span className="ml-0.5 rounded-full bg-rose-500/25 px-1.5 py-px font-mono text-[10px] text-rose-300">
                  {favCount}
                </span>
              )}
              {activeName === name && (
                <span className="absolute inset-x-4 -bottom-0.5 h-0.5 rounded-full bg-gradient-to-r from-[#FF4D6D] to-[#C20442]" />
              )}
            </button>
          ))}
          {/* Mobile-only install option — mirrors the desktop header button
              and shares the exact same installation handler. */}
          <InstallButton variant="nav-mobile" />
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <InstallButton variant="header" />
          <button
            onClick={() => setSearchOpen(true)}
            className="flex items-center gap-2 rounded-full glass px-3.5 py-2 text-sm text-white/70 transition-all hover:text-white hover:bg-white/10"
            aria-label="Search channels"
          >
            <Search className="h-4 w-4" />
            <span className="hidden md:inline">Search channels…</span>
            <kbd className="hidden rounded border border-white/15 bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-white/60 md:inline">
              ⌘K
            </kbd>
          </button>
          <button
            onClick={surprise}
            className="flex h-9 w-9 items-center justify-center rounded-full glass text-white/70 transition-all hover:rotate-12 hover:text-rose-300 hover:bg-white/10"
            aria-label="Surprise me with a random channel"
            title="Surprise me"
          >
            <Shuffle className="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>
  )
}
