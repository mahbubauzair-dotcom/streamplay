import type { Metadata } from "next";
import {
  PublicShell,
  PageIntro,
  CardGrid,
  PosterCard,
  SectionNote,
  GridWrap,
} from "@/components/public/public-shell";
import { CatalogSection } from "@/components/public/catalog-sections";
import {
  buildRegistry,
  entryYear,
  newReleaseEntries,
  trendingSeriesEntries,
  yearEntries,
  type RegistryEntry,
} from "@/lib/seo/registry";
import { publicPageMetadata } from "@/lib/seo/effective-metadata";
import { absoluteUrl } from "@/lib/seo/site";
import { breadcrumbLd, jsonLdScript } from "@/lib/seo/jsonld";

export const revalidate = 3600;

const ENTRY_INDEX = 5; // /drama/ landing in registry.landings

export async function generateMetadata(): Promise<Metadata> {
  return publicPageMetadata(buildRegistry().landings[ENTRY_INDEX]);
}

/**
 * Drama section — Indian & Pakistani daily dramas first (tier order mirrors
 * the registry: Daily Soaps → Hindi TV Shows → Pakistani Dramas → Indian
 * Web & TV Series; each tier sorted by episode count so the long-running
 * daily serials lead). All data comes from the verified catalog via the
 * registry — no invented facts, no availability promises.
 */
export default function DramaPage() {
  const reg = buildRegistry();
  const entry = reg.landings[ENTRY_INDEX];
  const tiers = [
    {
      heading: "Indian Daily Soaps",
      blurb: "The long-running Hindi serials — updated with the largest episode libraries first.",
      items: reg.dramaTiers.dailySoaps,
      limit: 48,
    },
    {
      heading: "Hindi TV Shows",
      blurb: "Popular Hindi television shows and serials from the catalogue.",
      items: reg.dramaTiers.hindiShows,
      limit: 48,
    },
    {
      heading: "Pakistani Dramas",
      blurb: "Pakistani drama serials, including HUM TV and ARY Digital titles.",
      items: reg.dramaTiers.pakistani,
      limit: 48,
    },
    {
      heading: "Indian Web & TV Series",
      blurb: "Indian series across streaming platforms and languages.",
      items: reg.dramaTiers.indianSeries,
      limit: 48,
    },
  ];

  const cardSub = (e: RegistryEntry) => {
    const bits: string[] = [];
    if (e.eps != null) bits.push(`${e.eps.toLocaleString("en-US")} episode${e.eps === 1 ? "" : "s"}`);
    const year = entryYear(e);
    if (year) bits.push(String(year));
    return bits.join(" · ") || undefined;
  };

  // Xtream-style category rail (server-rendered): tier anchors with live counts.
  const tierSlug = (heading: string) => `dramas-${heading.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
  const totalDramas = tiers.reduce((n, t) => n + t.items.length, 0);
  // Discovery walls — the same trio every content page carries, placed after
  // the tiered Indian/Pakistani walls so the owner's drama priority leads.
  // The set is the flattened tier walls (the page's actual data): drama
  // entries reused from /webseries/ live only in the tiers, not reg.dramas.
  const currentYear = new Date().getFullYear();
  const dramaWall = [
    ...reg.dramaTiers.dailySoaps,
    ...reg.dramaTiers.hindiShows,
    ...reg.dramaTiers.pakistani,
    ...reg.dramaTiers.indianSeries,
  ];
  const newReleases = newReleaseEntries(dramaWall, 24);
  const thisYear = yearEntries(dramaWall, currentYear, 24);
  const trending = trendingSeriesEntries(dramaWall, 24);

  return (
    <PublicShell>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={jsonLdScript(
          breadcrumbLd([
            { name: "Home", url: absoluteUrl("/") },
            { name: "Drama", url: entry.canonical },
          ])
        )}
      />
      <PageIntro
        h1={entry.h1}
        crumbs={[{ name: "Home", href: "/" }, { name: "Drama", href: "/drama/" }]}
        lede={
          <>
            Explore {reg.counts.dramasEligible.toLocaleString("en-US")} Indian and Pakistani
            dramas, daily soaps and TV shows from the StreamPlay catalogue. Series already
            profiled on StreamPlay link straight to their episode pages — open a title to see
            details and check viewing availability.
          </>
        }
      />
      <div className="mx-auto grid max-w-[1440px] items-start gap-6 px-0 lg:grid-cols-[276px_minmax(0,1fr)]">
        {/* category rail (desktop) — tiers with counts, anchor navigation */}
        <aside aria-label="Drama categories" className="sticky top-[84px] hidden max-h-[calc(100svh-108px)] overflow-y-auto rounded-[14px] border border-[#233041] bg-[#0C1420]/95 px-3 py-3 shadow-lg shadow-black/30 lg:mx-5 lg:block lg:px-3">
          <div className="flex items-baseline justify-between gap-2 px-1 pb-2">
            <p className="m-0 text-[15px] font-bold tracking-tight text-[#F7F7F8]">Categories</p>
            <span className="font-mono text-[11px] text-[#7E8CA0]">{totalDramas.toLocaleString("en-US")}</span>
          </div>
          <ul className="m-0 list-none space-y-0.5 p-0">
            <li>
              <a
                href="#dramas-top"
                className="flex items-center justify-between gap-2 rounded-[9px] bg-gradient-to-r from-[#E5093A]/90 to-[#C20442]/80 px-3 py-[7px] text-[13px] font-semibold text-white shadow-sm shadow-[#E5093A]/30"
              >
                <span>All Dramas</span>
                <span className="font-mono text-[11px] text-white/80">{totalDramas.toLocaleString("en-US")}</span>
              </a>
            </li>
            {tiers.map((t) => (
              <li key={t.heading}>
                <a
                  href={`#${tierSlug(t.heading)}`}
                  className="flex items-center justify-between gap-2 rounded-[9px] px-3 py-[7px] text-[13px] text-[#B9C6D7] transition-colors hover:bg-white/[0.06] hover:text-white"
                >
                  <span className="min-w-0 truncate">{t.heading}</span>
                  <span className="flex-none font-mono text-[11px] text-[#7E8CA0]">{t.items.length.toLocaleString("en-US")}</span>
                </a>
              </li>
            ))}
          </ul>
        </aside>

        <div id="dramas-top" className="min-w-0 scroll-mt-24">
      <GridWrap>
        {tiers.map((t) => (
          <section key={t.heading} aria-label={t.heading} id={tierSlug(t.heading)} className="scroll-mt-24">
            <div className="mx-auto mb-4 max-w-[1360px] px-5 md:px-12">
              <h2 className="text-lg font-bold tracking-tight">{t.heading}</h2>
              <p className="mt-1 text-xs leading-relaxed text-white/45">{t.blurb}</p>
            </div>
            <CardGrid>
              {t.items.slice(0, t.limit).map((e) => (
                <PosterCard
                  key={e.slug}
                  href={e.url}
                  title={e.h1}
                  sub={cardSub(e)}
                  img={e.ogImage}
                />
              ))}
            </CardGrid>
          </section>
        ))}
        <CatalogSection
          heading="New Releases"
          blurb="Dramas and serials with the newest release years in the catalogue."
          entries={newReleases}
          linkHref="/#/series"
          linkLabel="Open in app"
        />
        <CatalogSection
          heading={`${currentYear} Releases`}
          blurb={`Every drama the catalogue lists with a ${currentYear} release year.`}
          entries={thisYear}
          linkHref="/#/series"
          linkLabel="Open in app"
        />
        <CatalogSection
          heading="Trending Now"
          blurb="The longest-running serials on the network — the biggest daily episode libraries right now."
          entries={trending}
          linkHref="/#/series"
          linkLabel="Open in app"
        />
        <SectionNote>
          Titles are listed with their catalogue episode counts; episode availability inside
          the player may vary. Drama titles without a release year in the catalogue are
          listed without one.
        </SectionNote>
      </GridWrap>
        </div>
      </div>
    </PublicShell>
  );
}
