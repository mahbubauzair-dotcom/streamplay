import type { Metadata } from "next";
import { PublicShell } from "@/components/public/public-shell";
import { CatalogSection } from "@/components/public/catalog-sections";
import { WebseriesHero } from "@/components/webseries/webseries-hero";
import { WebseriesDiscovery } from "@/components/webseries/webseries-discovery";
import { buildRegistry, newReleaseEntries, trendingSeriesEntries, yearEntries } from "@/lib/seo/registry";
import { publicPageMetadata } from "@/lib/seo/effective-metadata";
import { absoluteUrl } from "@/lib/seo/site";
import { breadcrumbLd, collectionLd, jsonLdScript } from "@/lib/seo/jsonld";
import { listSeries, seriesFacets, spotlightSlides } from "@/lib/series-list";

export const revalidate = 3600;

const ENTRY_INDEX = 2; // /webseries/ landing in registry.landings
const PAGE_SIZE = 12;

// Approved design copy — rendered by the hero into the final HTML.
const HERO_SUBTITLE =
  "Discover web series and TV shows. Explore languages, seasons and episodes to find your next story.";

// Owner-supplied spotlight artwork titles (baked into the images). A slide
// links to a series detail page ONLY when the title matches a real catalogue
// series — see spotlightSlides(); everything else stays an honest label.
const SPOTLIGHT_TITLES = ["Carrie", "The Traitors (Telugu)", "Lanterns", "WAR"] as const;

export async function generateMetadata(): Promise<Metadata> {
  return publicPageMetadata(buildRegistry().landings[ENTRY_INDEX]);
}

export default function WebseriesPage() {
  const reg = buildRegistry();
  const entry = reg.landings[ENTRY_INDEX];
  const facets = seriesFacets();
  const initial = listSeries({ sort: "title", page: 1, limit: PAGE_SIZE });
  const slides = spotlightSlides(SPOTLIGHT_TITLES);

  // Discovery walls — the same trio every StreamPlay page carries, placed
  // after the discovery browser. Computed from verified catalog fields
  // (release year / episode counts) via the registry; SSR-crawlable links.
  const currentYear = new Date().getFullYear();
  const newReleases = newReleaseEntries(reg.series, 24);
  const thisYear = yearEntries(reg.series, currentYear, 24);
  const trending = trendingSeriesEntries(reg.series, 24);

  // JSON-LD ItemList carries ONLY real series that have a real public detail
  // route in the registry (name + canonical URL). Anything else is omitted —
  // structured data is never invented.
  const listItems = initial.items
    .map((s) => {
      const e = reg.series.find((x) => x.seriesId === s.id);
      return e ? { name: e.h1, url: e.canonical } : null;
    })
    .filter((x): x is { name: string; url: string } => x !== null);

  return (
    <PublicShell>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={jsonLdScript(
          breadcrumbLd([
            { name: "Home", url: absoluteUrl("/") },
            { name: "Web Series", url: entry.canonical },
          ])
        )}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={jsonLdScript(
          collectionLd({
            name: entry.h1,
            description: entry.description,
            url: entry.canonical,
            items: listItems,
          })
        )}
      />

      <div className="mx-auto max-w-[1360px] px-4 pb-20 pt-6 md:px-[clamp(16px,4vw,52px)] md:pt-8">
        <WebseriesHero title={entry.h1} subtitle={HERO_SUBTITLE} slides={slides} />
        <WebseriesDiscovery facets={facets} initialItems={initial.items} initialTotal={initial.total} />
      </div>

      {/* Discovery trio — same sections every StreamPlay page carries */}
      <div className="space-y-10 pb-20">
        <CatalogSection
          heading="New Releases"
          blurb="The newest release years in the catalogue — fresh shows first."
          entries={newReleases}
          linkHref="/#/series?sort=year"
          linkLabel="Open in app"
        />
        <CatalogSection
          heading={`${currentYear} Releases`}
          blurb={`Every show the catalogue lists with a ${currentYear} release year.`}
          entries={thisYear}
          linkHref="/#/series"
          linkLabel="Open in app"
        />
        <CatalogSection
          heading="Trending Now"
          blurb="The biggest libraries on the network — the shows with the most episodes right now."
          entries={trending}
          linkHref="/#/series"
          linkLabel="Open in app"
        />
      </div>
    </PublicShell>
  );
}
