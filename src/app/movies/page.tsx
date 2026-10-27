import type { Metadata } from "next";
import { PublicShell } from "@/components/public/public-shell";
import { CatalogSection } from "@/components/public/catalog-sections";
import { MoviesHero } from "@/components/movies/movies-hero";
import { MoviesDiscovery } from "@/components/movies/movies-discovery";
import { buildRegistry, newReleaseEntries, trendingMovieEntries, yearEntries } from "@/lib/seo/registry";
import { publicPageMetadata } from "@/lib/seo/effective-metadata";
import { absoluteUrl } from "@/lib/seo/site";
import { breadcrumbLd, collectionLd, jsonLdScript } from "@/lib/seo/jsonld";
import { listMovies, movieFacets } from "@/lib/movies-list";

export const revalidate = 3600;

const ENTRY_INDEX = 1; // /movies/ landing in registry.landings
const PAGE_SIZE = 12;

// Approved design copy — rendered by the hero into the final HTML.
const HERO_SUBTITLE = "Explore movies by category, language and release year.";

export async function generateMetadata(): Promise<Metadata> {
  return publicPageMetadata(buildRegistry().landings[ENTRY_INDEX]);
}

export default function MoviesPage() {
  const reg = buildRegistry();
  const entry = reg.landings[ENTRY_INDEX];
  const facets = movieFacets();
  const initial = listMovies({ sort: "title", page: 1, limit: PAGE_SIZE });

  // Discovery walls — the same trio every StreamPlay page carries, placed
  // after the discovery browser. Computed from verified catalog fields
  // (release year / stream id) via the registry; SSR-crawlable detail links.
  const currentYear = new Date().getFullYear();
  const newReleases = newReleaseEntries(reg.movies, 24);
  const thisYear = yearEntries(reg.movies, currentYear, 24);
  const trending = trendingMovieEntries(reg.movies, 24);

  // JSON-LD ItemList carries ONLY real movies that have a real public detail
  // route in the registry (name + canonical URL). Anything else is omitted —
  // structured data is never invented.
  const listItems = initial.items
    .map((m) => {
      const e = reg.movies.find((x) => x.movieId === m.id);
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
            { name: "Movies", url: entry.canonical },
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
        <MoviesHero title={entry.h1} subtitle={HERO_SUBTITLE} />
        <MoviesDiscovery facets={facets} initialItems={initial.items} initialTotal={initial.total} />
      </div>

      {/* Discovery trio — same sections every StreamPlay page carries */}
      <div className="space-y-10 pb-20">
        <CatalogSection
          heading="New Releases"
          blurb="The newest release years in the catalogue — fresh titles first."
          entries={newReleases}
          linkHref="/#/movies?sort=year"
          linkLabel="Open in app"
        />
        <CatalogSection
          heading={`${currentYear} Releases`}
          blurb={`Everything the catalogue lists with a ${currentYear} release year.`}
          entries={thisYear}
          linkHref={`/#/movies?year=${currentYear}`}
          linkLabel="Open in app"
        />
        <CatalogSection
          heading="Trending Now"
          blurb="The catalogue's newest arrivals — the titles uploaded to the network most recently."
          entries={trending}
          linkHref="/#/movies"
          linkLabel="Open in app"
        />
      </div>
    </PublicShell>
  );
}
