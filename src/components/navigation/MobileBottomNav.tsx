"use client"

/**
 * Mobile bottom navigation for the PUBLIC pages (server-rendered catalog +
 * legal pages): Home · Live TV · Movies · Series · Browse.
 *
 * Adapted from the owner's root-layout draft: instead of mounting an
 * always-on bar in the root layout (which would double up with the SPA's own
 * bottom bar on app screens), this component self-hides on SPA paths
 * ("/", /watch/…, /movie/…, /show/…, /favorites, /series, /admin…) where
 * components/tv/bottom-nav.tsx already provides the in-app bar. Content
 * clearance comes from a spacer in PublicShell, so public footers are never
 * covered. Hidden on ≥768px where the header nav takes over.
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import { House, Radio, Clapperboard, Tv, Drama, LayoutGrid } from "lucide-react";
import { matchAppPath } from "@/lib/routes";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/", label: "Home", icon: House, match: (p: string) => p === "/" },
  { href: "/live-tv/", label: "Live TV", icon: Radio, match: (p: string) => p.startsWith("/live-tv") },
  { href: "/movies/", label: "Movies", icon: Clapperboard, match: (p: string) => p.startsWith("/movies") },
  { href: "/webseries/", label: "Series", icon: Tv, match: (p: string) => p.startsWith("/webseries") },
  { href: "/drama/", label: "Drama", icon: Drama, match: (p: string) => p.startsWith("/drama") },
  { href: "/browse/", label: "Browse", icon: LayoutGrid, match: (p: string) => p.startsWith("/browse") },
] as const;

export function MobileBottomNav() {
  const pathname = usePathname() ?? "/";

  // SPA screens render their own bottom bar (components/tv/bottom-nav.tsx).
  if (pathname === "/" || matchAppPath(pathname)) return null;

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#0b0d13]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
      style={{ WebkitBackdropFilter: "blur(20px)" }}
    >
      <div className="mx-auto flex max-w-lg items-stretch px-1">
        {LINKS.map((l) => {
          const active = l.match(pathname);
          return (
            <Link
              key={l.href}
              href={l.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex min-h-[52px] min-w-[52px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-medium transition-colors",
                active ? "text-white" : "text-white/55 active:text-white/80"
              )}
            >
              <l.icon className="h-5 w-5" />
              {l.label}
              {active && <span aria-hidden className="absolute top-0 h-0.5 w-8 rounded-full bg-[#f0093a]" />}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
