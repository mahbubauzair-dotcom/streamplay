import Link from "next/link";
import type { ReactNode } from "react";

/**
 * Minimal static chrome for the public SEO pages (server components — no
 * SPA store / hash router state). Reuses the app's design tokens so the
 * pages feel native to StreamPlay. All navigation is real crawlable anchors.
 */

const NAV = [
  { href: "/", label: "Home" },
  { href: "/movies/", label: "Movies" },
  { href: "/webseries/", label: "Webseries" },
  { href: "/live-tv/", label: "Live TV" },
  { href: "/browse/", label: "Browse" },
] as const;

export function PublicShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b border-white/5 bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1360px] items-center justify-between px-5 md:px-12">
          <Link href="/" className="flex items-center gap-2.5 text-lg font-extrabold tracking-tight">
            <img src="/brand/icon-96.png" alt="" className="h-7 w-7 rounded-md" />
            StreamPlay
          </Link>
          <nav aria-label="Main navigation" className="flex items-center gap-5 text-sm font-medium text-white/70">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className="transition-colors hover:text-white">
                {n.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t border-white/5 py-8">
        <div className="mx-auto flex max-w-[1360px] flex-col gap-3 px-5 text-xs text-white/50 md:flex-row md:items-center md:justify-between md:px-12">
          <p>StreamPlay — Watch · Explore · Enjoy</p>
          <nav aria-label="Footer navigation" className="flex flex-wrap gap-4">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className="transition-colors hover:text-white">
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

export function PageIntro({
  h1,
  lede,
  crumbs,
}: {
  h1: string;
  lede: ReactNode;
  crumbs: { name: string; href: string }[];
}) {
  return (
    <div className="mx-auto max-w-[1360px] px-5 pt-10 md:px-12">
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
