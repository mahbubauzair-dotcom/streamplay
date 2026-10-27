import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { PublicNav } from "@/components/public/public-nav";

/**
 * Static chrome for the public SEO pages (server components — no SPA store /
 * hash router state). The header intentionally mirrors the in-app navbar
 * (same wordmark, same labels, same order, same active underline) so moving
 * between the app and the catalog pages feels like one site. All navigation
 * is real crawlable anchors.
 */

const FOOTER_NAV = [
  { href: "/", label: "Home" },
  { href: "/browse/", label: "Watch" },
  { href: "/live-tv/", label: "Live TV" },
  { href: "/movies/", label: "Movies" },
  { href: "/webseries/", label: "Webseries" },
  { href: "/drama/", label: "Drama" },
  { href: "/#/favorites", label: "My List" },
  { href: "/#/devices", label: "Devices" },
] as const;

export function PublicShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="sticky top-0 z-40 w-full border-b border-white/8 bg-[oklch(0.15_0.02_262/0.92)] shadow-sm shadow-black/20 backdrop-blur-xl">
        <div className="mx-auto flex h-16 w-full max-w-[1440px] items-center gap-[clamp(18px,3vw,42px)] px-4 md:px-[clamp(16px,4vw,52px)]">
          <Link
            href="/"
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
          </Link>
          <PublicNav />
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t border-white/5 py-8">
        <div className="mx-auto flex max-w-[1360px] flex-col gap-3 px-5 text-xs text-white/50 md:flex-row md:items-center md:justify-between md:px-12">
          <p>StreamPlay — Watch · Explore · Enjoy</p>
          <nav aria-label="Footer navigation" className="flex flex-wrap gap-4">
            {FOOTER_NAV.map((n) => (
              <Link key={n.label} href={n.href} className="transition-colors hover:text-white">
                {n.label}
              </Link>
            ))}
          </nav>
        </div>
        <nav
          aria-label="Legal links"
          className="mx-auto mt-4 flex max-w-[1360px] flex-wrap gap-4 px-5 text-xs text-white/50 md:px-12"
        >
          <Link href="/privacy-policy/" className="transition-colors hover:text-white">
            Privacy Policy
          </Link>
          <Link href="/terms-of-service/" className="transition-colors hover:text-white">
            Terms of Service
          </Link>
        </nav>
      </footer>
      {/* spacer so the fixed mobile bottom bar never covers the footer */}
      <div aria-hidden className="h-[64px] md:hidden" />
    </div>
  );
}

/**
 * Same "← Back" affordance the in-app detail views have
 * (view-show / view-movie / view-watch): plain link, no history dependence —
 * works from search engines and shared links too.
 */
export function BackLink({ href, label = "Back" }: { href: string; label?: string }) {
  return (
    <Link
      href={href}
      className="mb-5 inline-flex items-center gap-1.5 text-sm text-white/55 transition-colors hover:text-white"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden />
      {label}
    </Link>
  );
}

export function PageIntro({
  h1,
  lede,
  crumbs,
  backHref,
}: {
  h1: string;
  lede: ReactNode;
  crumbs: { name: string; href: string }[];
  backHref?: string;
}) {
  return (
    <div className="mx-auto max-w-[1360px] px-5 pt-10 md:px-12">
      {backHref && <BackLink href={backHref} />}
      <nav aria-label="Breadcrumb" className="mb-4 text-xs text-white/50">
        <ol className="flex flex-wrap items-center gap-1.5">
          {crumbs.map((c, i) => (
            <li key={c.href} className="flex items-center gap-1.5">
              {i > 0 && <span aria-hidden>/</span>}
              <Link href={c.href} className="transition-colors hover:text-white">
                {c.name}
              </Link>
            </li>
          ))}
        </ol>
      </nav>
      <h1 className="text-[30px] font-bold leading-[1.15] tracking-[-0.8px] max-[760px]:text-[24px]">{h1}</h1>
      <div className="mt-3 max-w-[720px] text-sm leading-[1.7] text-white/60">{lede}</div>
    </div>
  );
}

export function CardGrid({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto grid max-w-[1360px] grid-cols-2 gap-4 px-5 sm:grid-cols-3 md:grid-cols-4 md:px-12 lg:grid-cols-6">
      {children}
    </div>
  );
}

export function PosterCard({
  href,
  title,
  sub,
  img,
}: {
  href: string;
  title: string;
  sub?: string;
  img: string | null;
}) {
  return (
    <Link href={href} className="group block">
      <div className="relative aspect-[2/3] overflow-hidden rounded-xl bg-white/5 ring-1 ring-white/10 transition-all group-hover:ring-[#E5093A]/60">
        {img ? (
          <img
            src={img}
            alt={title}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-2xl text-white/25">StreamPlay</div>
        )}
      </div>
      <span className="mt-2 line-clamp-2 block text-[13px] font-semibold leading-snug text-white/90 group-hover:text-white">
        {title}
      </span>
      {sub && <span className="mt-0.5 block text-[11px] text-white/45">{sub}</span>}
    </Link>
  );
}

export function SectionNote({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto max-w-[1360px] px-5 md:px-12">
      <p className="mt-6 text-xs leading-relaxed text-white/40">{children}</p>
    </div>
  );
}

export function GridWrap({ children }: { children: ReactNode }) {
  return <div className="mt-8 space-y-8 pb-16">{children}</div>;
}
