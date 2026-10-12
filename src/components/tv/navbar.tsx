"use client"

/**
 * StreamPlay header — approved 2026 redesign.
 * Home · Watch · Live TV · Movies · Webseries · My List · Devices, functional search,
 * truthful notifications, and the SHARED PWA install control (single handler
 * in @/lib/pwa-install, same as the footer). Live TV scrolls to the homepage
 * section; every other label maps to a real route. Old deep links (#/,
 * #/browse, #/movies, #/series, #/favorites) all keep working.
 */
import { useEffect, useState } from "react"
import { Bell, Clapperboard, Heart, House, ListVideo, Menu, MonitorPlay, MonitorSmartphone, Radio, Search, Shuffle, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { navigate, useHashRoute } from "@/lib/router"
import { useStreamPlay } from "@/lib/store"
import { InstallButton } from "@/components/tv/install-button"
import { openInfo } from "@/components/tv/info-dialogs"

export function Navbar() {
  const route = useHashRoute()
  const setSearchOpen = useStreamPlay((s) => s.setSearchOpen)
  const favCount = useStreamPlay((s) => s.favs.length)
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth > 900) setMenuOpen(false)
    }
    window.addEventListener("resize", onResize)
    return () => window.removeEventListener("resize", onResize)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false)
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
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

  // Live TV → the homepage's Live TV section (real functionality). From another
  // route, go home first, then scroll once the section has rendered.
  const goLiveTv = () => {
    setMenuOpen(false)
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const scroll = () =>
      document.getElementById("sp-livetv")?.scrollIntoView({
        behavior: reduced ? "auto" : "smooth",
        block: "start",
      })
    if (route.name === "home") {
      scroll()
      return
    }
    navigate("#/")
    let tries = 0
    const tick = () => {
      if (document.getElementById("sp-livetv")) {
        scroll()
        return
      }
      if (++tries < 60) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }

  const activeName =
    route.name === "watch" || route.name === "browse"
      ? "browse"
      : route.name === "movie" || route.name === "movies"
        ? "cinema"
        : route.name === "favorites"
          ? "mylist"
          : route.name

  const linkCls = (active: boolean) =>
    cn(
      "relative whitespace-nowrap px-0 py-[23px] text-xs transition-colors max-[980px]:text-[11px]",
      active ? "text-white" : "text-[#d3d7e0]/85 hover:text-white",
      "focus-visible:outline-2 focus-visible:outline-ring"
    )

  const underline = (active: boolean) =>
    active && (
      <span
        aria-hidden
        className="absolute inset-x-0 bottom-[15px] h-0.5 rounded-full bg-[#ff315f]"
      />
    )

  const links = (
    <>
      <button onClick={() => { setMenuOpen(false); navigate("#/") }} className={linkCls(activeName === "home")} aria-current={activeName === "home" ? "page" : undefined}>
        Home {underline(activeName === "home")}
      </button>
      <button onClick={() => { setMenuOpen(false); navigate("#/browse") }} className={linkCls(activeName === "browse")} aria-current={activeName === "browse" ? "page" : undefined}>
        Watch {underline(activeName === "browse")}
      </button>
      <button onClick={goLiveTv} className={linkCls(false)}>
        Live TV
      </button>
      <button onClick={() => { setMenuOpen(false); navigate("#/movies") }} className={linkCls(activeName === "cinema")} aria-current={activeName === "cinema" ? "page" : undefined}>
        Movies {underline(activeName === "cinema")}
      </button>
      <button onClick={() => { setMenuOpen(false); navigate("#/series") }} className={linkCls(activeName === "series")} aria-current={activeName === "series" ? "page" : undefined}>
        Webseries {underline(activeName === "series")}
      </button>
      <button onClick={() => { setMenuOpen(false); navigate("#/favorites") }} className={linkCls(activeName === "mylist")} aria-current={activeName === "mylist" ? "page" : undefined}>
        My List {favCount > 0 && <span className="ml-1 rounded-full bg-[#ee0a3b1f] px-1.5 py-px font-mono text-[10px] text-[#ff567a]">{favCount}</span>}
        {underline(activeName === "mylist")}
      </button>
      <button onClick={() => { setMenuOpen(false); openInfo("devices") }} className={linkCls(false)}>
        Devices
      </button>
    </>
  )

  return (
    <header
      className="sticky top-0 z-50 w-full border-b border-white/8 bg-[oklch(0.15_0.02_262/0.92)] text-[#f7f8fb] shadow-sm shadow-black/20 backdrop-blur-xl"
      role="banner"
    >
      <div className="mx-auto flex min-h-[64px] w-full max-w-[1440px] items-center gap-[clamp(18px,3vw,42px)] px-4 max-[760px]:min-h-[62px] md:px-[clamp(16px,4vw,52px)]">
        {/* brand */}
        <button
          onClick={() => navigate("#/")}
          className="flex flex-none items-center gap-2.5 focus-visible:outline-2 focus-visible:outline-ring"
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

        {/* desktop nav */}
        <nav aria-label="Main navigation" className="ml-auto hidden items-center gap-[clamp(14px,2.2vw,30px)] min-[900px]:flex">
          {links}
        </nav>

        {/* actions */}
        <div className={cn("flex flex-none items-center gap-[clamp(10px,1.5vw,20px)]", "min-[900px]:ml-0 ml-auto")}>
          <button
            onClick={() => setSearchOpen(true)}
            className="flex h-9 w-9 items-center justify-center rounded-full text-[#e9edf5] transition-colors hover:text-[#ff315f] focus-visible:outline-2 focus-visible:outline-ring"
            aria-label="Search channels, movies and series"
            title="Search"
          >
            <Search className="h-[18px] w-[18px]" />
          </button>
          <button
            onClick={() => openInfo("notifications")}
            className="flex h-9 w-9 items-center justify-center rounded-full text-[#e9edf5] transition-colors hover:text-[#ff315f] focus-visible:outline-2 focus-visible:outline-ring"
            aria-label="Notifications"
            title="Notifications"
          >
            <Bell className="h-[18px] w-[18px]" />
          </button>
          {/* Shared PWA install control — same handler as the footer */}
          <InstallButton variant="header" />
          <button
            onClick={surprise}
            className="hidden h-9 w-9 items-center justify-center rounded-full text-[#e9edf5] transition-all hover:rotate-12 hover:text-[#ff315f] focus-visible:outline-2 focus-visible:outline-ring lg:flex"
            aria-label="Surprise me with a random channel"
            title="Surprise me"
          >
            <Shuffle className="h-4 w-4" />
          </button>
          <button
            onClick={() => setMenuOpen((o) => !o)}
            className="flex h-9 w-9 items-center justify-center rounded-full text-[#e9edf5] transition-colors hover:text-[#ff315f] focus-visible:outline-2 focus-visible:outline-ring min-[900px]:hidden"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            aria-controls="sp-mobile-nav"
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* mobile menu */}
      <nav
        id="sp-mobile-nav"
        aria-label="Mobile navigation"
        hidden={!menuOpen}
        className="absolute inset-x-0 top-full max-h-[calc(100svh-62px)] overflow-y-auto border-t border-white/10 bg-[oklch(0.15_0.02_262/0.98)] backdrop-blur-xl min-[900px]:hidden"
      >
        <div className="grid grid-cols-1 gap-1 px-4 py-3">
          <MobileLink icon={House} label="Home" active={activeName === "home"} onClick={() => { setMenuOpen(false); navigate("#/") }} />
          <MobileLink icon={ListVideo} label="Watch" active={activeName === "browse"} onClick={() => { setMenuOpen(false); navigate("#/browse") }} />
          <MobileLink icon={Radio} label="Live TV" onClick={goLiveTv} />
          <MobileLink icon={Clapperboard} label="Movies" active={activeName === "cinema"} onClick={() => { setMenuOpen(false); navigate("#/movies") }} />
          <MobileLink icon={MonitorPlay} label="Webseries" active={activeName === "series"} onClick={() => { setMenuOpen(false); navigate("#/series") }} />
          <MobileLink icon={Heart} label="My List" badge={favCount > 0 ? favCount : undefined} active={activeName === "mylist"} onClick={() => { setMenuOpen(false); navigate("#/favorites") }} />
          <MobileLink icon={MonitorSmartphone} label="Devices" onClick={() => { setMenuOpen(false); openInfo("devices") }} />
          <div className="mt-2 border-t border-white/10 pt-3 pb-1">
            <InstallButton variant="footer" />
          </div>
        </div>
      </nav>
    </header>
  )
}

function MobileLink({
  icon: Icon,
  label,
  onClick,
  active,
  badge,
}: {
  icon: React.ComponentType<{ className?: string }>
  label: string
  onClick: () => void
  active?: boolean
  badge?: number
}) {
  return (
    <button
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center gap-3 rounded-lg px-3 py-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-ring",
        active ? "bg-[#ee0a3b19] text-[#ff688d]" : "text-[#d3d7e0] hover:bg-white/5 hover:text-white"
      )}
    >
      <Icon className="h-4 w-4" />
      {label}
      {badge != null && (
        <span className="ml-auto rounded-full bg-[#ee0a3b1f] px-1.5 py-px font-mono text-[10px] text-[#ff567a]">
          {badge}
        </span>
      )}
    </button>
  )
}
