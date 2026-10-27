import type { Metadata } from "next";
import Link from "next/link";
import { PublicShell, PageIntro, PosterCard, SectionNote } from "@/components/public/public-shell";
import { CatalogSection } from "@/components/public/catalog-sections";
import {
  buildRegistry,
  getChannelRecord,
  newReleaseEntries,
  trendingSeriesEntries,
  yearEntries,
  type RegistryEntry,
} from "@/lib/seo/registry";
import { publicPageMetadata } from "@/lib/seo/effective-metadata";
import { absoluteUrl } from "@/lib/seo/site";
import { breadcrumbLd, jsonLdScript } from "@/lib/seo/jsonld";

export const revalidate = 3600;

const ENTRY_INDEX = 4; // /browse/ landing in registry.landings

export async function generateMetadata(): Promise<Metadata> {
  return publicPageMetadata(buildRegistry().landings[ENTRY_INDEX]);
}

/** First-letter bucket for the A–Z directory; non A–Z names go to "#". */
function letterBucket(name: string): string {
  const c = name.trim().charAt(0).toUpperCase();
  return c >= "A" && c <= "Z" ? c : "#";
}

export default function BrowsePage() {
  const reg = buildRegistry();
  const entry = reg.landings[ENTRY_INDEX];

  // A–Z directory of EVERY eligible verified channel — the complete,
  // crawlable surface for channel detail pages. Grouped by first letter;
  // the registry order is already title-sorted and grouping preserves it.
  const groups = new Map<string, RegistryEntry[]>();
  for (const e of reg.channels) {
    const l = letterBucket(e.h1);
    const list = groups.get(l);
    if (list) list.push(e);
    else groups.set(l, [e]);
  }
  const letters = [...groups.keys()].sort((a, b) => {
    if (a === "#") return 1;
    if (b === "#") return -1;
    return a.localeCompare(b);
  });
  // Featured movies/series walls — the catalogue-level page names movies and
  // series in its approved description, so it must actually surface them.
  const featuredMovies = reg.movies.slice(0, 12);
  const featuredSeries = reg.series.slice(0, 12);
  // Discovery trio (movies + series mixed), between the featured walls and
  // the A–Z channel directory — compact (12 cards) to keep the page light.
  const currentYear = new Date().getFullYear();
  const mixed = [...reg.movies, ...reg.series];
  const mixedReleases = newReleaseEntries(mixed, 12);
  const mixedThisYear = yearEntries(mixed, currentYear, 12);

  return (
    <PublicShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdScript(
        breadcrumbLd([
          { name: "Home", url: absoluteUrl("/") },
          { name: "Browse", url: entry.canonical },
        ])
      )} />
      <PageIntro
        h1={entry.h1}
        crumbs={[{ name: "Home", href: "/" }, { name: "Browse", href: "/browse/" }]}
        lede={
          <>
            Browse the StreamPlay catalogue: featured movies and series below, then the complete
            live TV directory — all {reg.counts.channelsEligible.toLocaleString("en-US")} verified
            channels A–Z. Every entry links to a detail page; the filterable discovery experience
            lives in the{" "}
            <a className="underline underline-offset-2 hover:text-white" href="/#/browse">
              StreamPlay app
            </a>
            . Prefer browsing by genre? See the{" "}
            <Link className="underline underline-offset-2 hover:text-white" href="/live-tv/">
              category directory
            </Link>
            .
          </>
        }
      />

      {/* Featured movies + series — keeps this catalogue page accurate to its
          approved description ("movies, series and live channels") */}
      <section aria-label="Featured movies" className="mt-10">
        <div className="mx-auto mb-4 flex max-w-[1360px] flex-wrap items-baseline justify-between gap-2 px-5 md:px-12">
          <h2 className="text-xl font-bold tracking-tight">Featured movies</h2>
          <Link href="/movies/" className="text-xs text-white/50 transition-colors hover:text-white">
            All movies →
          </Link>
        </div>
        <div className="mx-auto grid max-w-[1360px] grid-cols-2 gap-4 px-5 sm:grid-cols-3 md:grid-cols-4 md:px-12 lg:grid-cols-6">
          {featuredMovies.map((e) => (
            <PosterCard key={e.slug} href={e.url} title={e.h1} img={e.ogImage} />
          ))}
        </div>
      </section>

      <section aria-label="Featured series" className="mt-10">
        <div className="mx-auto mb-4 flex max-w-[1360px] flex-wrap items-baseline justify-between gap-2 px-5 md:px-12">
          <h2 className="text-xl font-bold tracking-tight">Featured series</h2>
          <Link href="/webseries/" className="text-xs text-white/50 transition-colors hover:text-white">
            All series →
          </Link>
        </div>
        <div className="mx-auto grid max-w-[1360px] grid-cols-2 gap-4 px-5 sm:grid-cols-3 md:grid-cols-4 md:px-12 lg:grid-cols-6">
          {featuredSeries.map((e) => (
            <PosterCard key={e.slug} href={e.url} title={e.h1} sub={e.eps != null ? `${e.eps} episodes` : undefined} img={e.ogImage} />
          ))}
        </div>
      </section>

      {/* Discovery trio — same sections every StreamPlay page carries */}
      <div className="mt-10 space-y-10">
        <CatalogSection
          heading="New Releases"
          blurb="The newest release years across movies and series, in one wall."
          entries={mixedReleases}
          limit={12}
        />
        <CatalogSection
          heading={`${currentYear} Releases`}
          blurb={`Movies and series the catalogue lists with a ${currentYear} release year.`}
          entries={mixedThisYear}
          limit={12}
        />
        <CatalogSection
          heading="Trending Now"
          blurb="The biggest libraries on the network — the shows with the most episodes right now."
          entries={trendingSeriesEntries(reg.series, 12)}
          limit={12}
        />
      </div>

      {/* A–Z jump nav */}
      <nav aria-label="Alphabet index" className="mx-auto mt-6 max-w-[1360px] px-5 md:px-12">
        <div className="flex flex-wrap gap-1.5">
          {letters.map((l) => (
            <a
              key={l}
              href={`#letter-${l === "#" ? "other" : l}`}
              className="flex h-8 min-w-8 items-center justify-center rounded-md border border-white/10 bg-white/5 px-2 text-xs font-semibold text-white/70 transition-colors hover:border-[#E5093A]/50 hover:text-white"
            >
              {l}
            </a>
          ))}
        </div>
      </nav>

      <div className="mt-10 space-y-10 pb-16">
        {letters.map((l) => (
          <section key={l} aria-label={`Channels starting with ${l}`}>
            <div className="mx-auto max-w-[1360px] px-5 md:px-12">
              <h2 id={`letter-${l === "#" ? "other" : l}`} className="mb-4 scroll-mt-24 text-xl font-bold tracking-tight">
                {l}
                <span className="ml-2 text-sm font-normal text-white/40">
                  {groups.get(l)!.length} channels
                </span>
              </h2>
            </div>
            <div className="mx-auto grid max-w-[1360px] grid-cols-2 gap-4 px-5 sm:grid-cols-3 md:grid-cols-4 md:px-12 lg:grid-cols-6">
              {groups.get(l)!.map((e) => {
                const ch = getChannelRecord(e.channelId!);
                return (
                  <PosterCard
                    key={e.slug}
                    href={e.url}
                    title={e.h1}
                    sub={ch?.country ? ch.country.toUpperCase() : undefined}
                    img={e.ogImage}
                  />
                );
              })}
            </div>
          </section>
        ))}
      </div>

      <SectionNote>
        This directory lists verified channels from the StreamPlay catalog with their name, logo
        and country. StreamPlay lists free, publicly available channels; underlying stream sources
        are never published on public pages. Watching, favorites and playback controls run inside
        the StreamPlay app.
      </SectionNote>
    </PublicShell>
  );
}
