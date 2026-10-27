"use client"

/**
 * Header navigation for the PUBLIC pages — mirrors the in-app navbar
 * (components/tv/navbar.tsx): same labels, same order, same active-underline
 * treatment, same hamburger below 900px. Client component only because the
 * active section is derived from the live pathname; every entry is a real
 * crawlable <a>/<Link> anchor, so SSR output (and SEO) is unchanged.
 *
 * "My List" lives inside the app (hash route) — it links into the SPA like
 * the "Watch on StreamPlay" buttons do. It is never marked active here.
 */

import { useEffect, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Drama, Heart, House, LayoutGrid, Menu, MonitorPlay, Radio, X } from "lucide-react"
import { cn } from "@/lib/utils"

export const PUBLIC_NAV = [
  { href: "/", label: "Home", match: (p: string) => p === "/" },
  { href: "/browse/", label: "Watch", match: (p: string) => p.startsWith("/browse") },
  { href: "/live-tv/", label: "Live TV", match: (p: string) => p.startsWith("/live-tv") },
  { href: "/movies/", label: "Movies", match: (p: string) => p.startsWith("/movies") },
  { href: "/webseries/", label: "Webseries", match: (p: string) => p.startsWith("/webseries") },
  { href: "/drama/", label: "Drama", match: (p: string) => p.startsWith("/drama") },
  { href: "/#/favorites", label: "My List", match: () => false },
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

      {/* mobile hamburger — below 900px, same as the in-app navbar */}
      <button
        onClick={() => setMenuOpen((o) => !o)}
        className="ml-auto flex h-9 w-9 flex-none items-center justify-center rounded-full text-[#e9edf5] transition-colors hover:text-[#ff315f] focus-visible:outline-2 focus-visible:outline-ring min-[900px]:hidden"
        aria-label={menuOpen ? "Close menu" : "Open menu"}
        aria-expanded={menuOpen}
        aria-controls="sp-public-nav"
      >
        {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
      </button>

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
