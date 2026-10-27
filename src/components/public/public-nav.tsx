"use client"

/**
 * Header navigation for the PUBLIC pages — mirrors the in-app navbar
 * (components/tv/navbar.tsx): same labels, same order, same active-underline
 * treatment, same hamburger below 900px, and the SAME right-side action
 * cluster (search · notifications · Sign in) so every page of the site
 * carries an identical header. Client component only because the active
 * section is derived from the live pathname; every entry is a real
 * crawlable <a>/<Link> anchor, so SSR output (and SEO) is unchanged.
 *
 * App-only destinations deep-link into the SPA via hash: "My List" →
 * /#/favorites, "Devices" → /#/devices, notifications → /#/notifications,
 * Sign in → /#/signin (AppShell translates those hashes into the same
 * dialogs the in-app navbar opens). They are never marked active here.
 */

import { useEffect, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Bell, Drama, Heart, House, LayoutGrid, LogIn, Menu, MonitorPlay, Radio, Search, X } from "lucide-react"
import { cn } from "@/lib/utils"

export const PUBLIC_NAV = [
  { href: "/", label: "Home", match: (p: string) => p === "/" },
  { href: "/browse/", label: "Watch", match: (p: string) => p.startsWith("/browse") },
  { href: "/live-tv/", label: "Live TV", match: (p: string) => p.startsWith("/live-tv") },
  { href: "/movies/", label: "Movies", match: (p: string) => p.startsWith("/movies") },
  { href: "/webseries/", label: "Webseries", match: (p: string) => p.startsWith("/webseries") },
  { href: "/drama/", label: "Drama", match: (p: string) => p.startsWith("/drama") },
  { href: "/#/favorites", label: "My List", match: () => false },
  { href: "/#/devices", label: "Devices", match: () => false },
] as const

export function PublicNav() {
  const pathname = usePathname() ?? "/"
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth > 900) setMenuOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false)
    }
    window.addEventListener("resize", onResize)
    document.addEventListener("keydown", onKey)
    return () => {
      window.removeEventListener("resize", onResize)
      document.removeEventListener("keydown", onKey)
    }
  }, [])

  const linkCls = (active: boolean) =>
    cn(
      "relative whitespace-nowrap py-[23px] text-xs transition-colors",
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

  const iconBtn =
    "flex h-9 w-9 items-center justify-center rounded-full text-[#e9edf5] transition-colors hover:text-[#ff315f] focus-visible:outline-2 focus-visible:outline-ring"

  return (
    <>
      {/* desktop nav — same breakpoint and styling as the in-app navbar */}
      <nav aria-label="Main navigation" className="ml-auto hidden items-center gap-[clamp(14px,2.2vw,30px)] min-[900px]:flex">
        {PUBLIC_NAV.map((n) => {
          const active = n.match(pathname)
          return (
            <Link
              key={n.label}
              href={n.href}
              onClick={() => setMenuOpen(false)}
              className={linkCls(active)}
              aria-current={active ? "page" : undefined}
            >
              {n.label}
              {underline(active)}
            </Link>
          )
        })}
      </nav>

      {/* right-side action cluster — mirrors the in-app navbar (search · notifications · Sign in) */}
      <div className="ml-auto flex flex-none items-center gap-[clamp(8px,1.2vw,16px)] min-[900px]:ml-0">
        <Link href="/#/browse" className={iconBtn} aria-label="Search channels, movies and series" title="Search">
          <Search className="h-[18px] w-[18px]" />
        </Link>
        <Link href="/#/notifications" className={cn(iconBtn, "hidden min-[900px]:flex")} aria-label="Notifications" title="Notifications">
          <Bell className="h-[18px] w-[18px]" />
        </Link>
        <Link
          href="/#/signin"
          className="flex h-9 items-center gap-1.5 rounded-full bg-gradient-to-r from-[#E5093A] to-[#C20442] px-3.5 text-xs font-semibold text-white transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-ring"
        >
          <LogIn className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Sign in</span>
        </Link>

        {/* mobile hamburger — below 900px, same as the in-app navbar */}
        <button
          onClick={() => setMenuOpen((o) => !o)}
          className={cn(iconBtn, "min-[900px]:hidden")}
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          aria-expanded={menuOpen}
          aria-controls="sp-public-nav"
        >
          {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      <nav
        id="sp-public-nav"
        aria-label="Mobile navigation"
        hidden={!menuOpen}
        className="absolute inset-x-0 top-full max-h-[calc(100svh-64px)] overflow-y-auto border-t border-white/10 bg-[oklch(0.15_0.02_262/0.98)] backdrop-blur-xl min-[900px]:hidden"
      >
        <div className="grid grid-cols-1 gap-1 px-4 py-3">
          {PUBLIC_NAV.map((n) => {
            const active = n.match(pathname)
            const Icon =
              n.label === "Home" ? House
              : n.label === "Watch" ? LayoutGrid
              : n.label === "Live TV" ? Radio
              : n.label === "Movies" ? MonitorPlay
              : n.label === "Webseries" ? MonitorPlay
              : n.label === "Drama" ? Drama
              : n.label === "Devices" ? MonitorPlay
              : Heart
            return (
              <Link
                key={n.label}
                href={n.href}
                onClick={() => setMenuOpen(false)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                  active ? "bg-[#ee0a3b19] text-[#ff688d]" : "text-[#d3d7e0] hover:bg-white/5 hover:text-white"
                )}
              >
                <Icon className="h-[18px] w-[18px] text-[#ff567a]" />
                {n.label}
              </Link>
            )
          })}
        </div>
      </nav>
    </>
  )
}
