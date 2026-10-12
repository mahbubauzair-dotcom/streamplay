"use client"

/**
 * Mobile bottom app bar — Home · Live TV · Movies · Search · Library.
 * Touch-first counterpart to the desktop navbar: fixed, respects
 * env(safe-area-inset-bottom), hidden on ≥768px where the top navbar and
 * ⌘K command palette take over. Desktop behavior is unchanged.
 */
import { Home, Library, Radio, Clapperboard, Search } from "lucide-react"
import { useHashRoute } from "@/lib/router"
import { useStreamPlay } from "@/lib/store"
import { cn } from "@/lib/utils"

export function BottomNav() {
  const route = useHashRoute()
  const setSearchOpen = useStreamPlay((s) => s.setSearchOpen)
  const favCount = useStreamPlay((s) => s.favs.length)

  const go = (hash: string) => (e: React.MouseEvent) => {
    e.preventDefault()
    if (location.hash === hash || (hash === "#/" && (location.hash === "" || location.hash === "#"))) {
      // re-tap on the active tab: scroll back to top
      window.scrollTo({ top: 0, behavior: "smooth" })
      return
    }
    location.hash = hash
  }

  const active = (() => {
    if (route.name === "home") return "home"
    if (route.name === "browse" || route.name === "watch") return "livetv"
    if (route.name === "movies" || route.name === "movie") return "movies"
    if (route.name === "favorites") return "library"
    return ""
  })()

  const item = (
    label: string,
    icon: React.ReactNode,
    target: string,
    isActive: boolean,
    badge?: number
  ) => (
    <a
      key={label}
      href={target}
      onClick={go(target)}
      aria-current={isActive ? "page" : undefined}
      className={cn(
        "relative flex min-h-[52px] min-w-[52px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-medium transition-colors",
        isActive ? "text-white" : "text-white/55 active:text-white/80"
      )}
    >
      <span className="relative">
        {icon}
        {badge ? (
          <span
            key={badge}
            className="absolute -right-2 -top-1.5 rounded-full bg-[#f0093a] px-1 min-w-[14px] text-center text-[8px] font-bold leading-[14px] text-white"
          >
            {badge > 99 ? "99+" : badge}
          </span>
        ) : null}
      </span>
      {label}
      {isActive && (
        <span
          aria-hidden
          className="absolute top-0 h-0.5 w-8 rounded-full bg-[#f0093a]"
        />
      )}
    </a>
  )

  return (
    <nav
      aria-label="Bottom navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#0b0d13]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
      style={{ WebkitBackdropFilter: "blur(20px)" }}
    >
      <div className="mx-auto flex max-w-lg items-stretch px-1">
        {item("Home", <Home className="h-5 w-5" />, "#/", active === "home")}
        {item("Live TV", <Radio className="h-5 w-5" />, "#/browse", active === "livetv")}
        {item("Movies", <Clapperboard className="h-5 w-5" />, "#/movies", active === "movies")}
        <button
          onClick={() => setSearchOpen(true)}
          aria-label="Search"
          className="flex min-h-[52px] min-w-[52px] flex-1 flex-col items-center justify-center gap-0.5 py-1.5 text-[10px] font-medium text-white/55 transition-colors active:text-white/80"
        >
          <Search className="h-5 w-5" />
          Search
        </button>
        {item(
          "Library",
          <Library className="h-5 w-5" />,
          "#/favorites",
          active === "library",
          favCount || undefined
        )}
      </div>
    </nav>
  )
}
