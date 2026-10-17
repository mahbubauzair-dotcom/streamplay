import type { Metadata } from "next";
import { PublicShell } from "@/components/public/public-shell";
import { LiveTvDiscovery } from "@/components/live-tv/live-tv-discovery";
import { LiveTvHero } from "@/components/live-tv/live-tv-hero";
import { buildRegistry, findChannelEntry } from "@/lib/seo/registry";
import { publicPageMetadata } from "@/lib/seo/effective-metadata";
import { absoluteUrl } from "@/lib/seo/site";
import { breadcrumbLd, collectionLd, jsonLdScript } from "@/lib/seo/jsonld";
import { buildLiveTvFacets } from "@/lib/live-tv-facets";
import { queryChannels } from "@/lib/catalog";

export const revalidate = 3600;

const ENTRY_INDEX = 3; // /live-tv/ landing in registry.landings
const PAGE_SIZE = 36;

// Approved copy (spec) — rendered by the hero into the final HTML.
const HERO_SUBTITLE =
  "Explore live TV channels from around the world. Browse by category or country and start watching on StreamPlay.";

export async function generateMetadata(): Promise<Metadata> {
  return publicPageMetadata(buildRegistry().landings[ENTRY_INDEX]);
}

export default function LiveTvPage() {
  const reg = buildRegistry();
  const entry = reg.landings[ENTRY_INDEX];
  const facets = buildLiveTvFacets();
  const initial = queryChannels({ eligible: true, sort: "relevance", page: 1, limit: PAGE_SIZE });

  // JSON-LD ItemList carries ONLY real featured channels that have a real
  // public profile route in the registry (name + canonical URL). Anything
  // without a route is omitted — structured data is never invented.
  const featuredItems = facets.featured
    .map((ch) => {
      const e = findChannelEntry(String(ch.id));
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
            { name: "Live TV", url: entry.canonical },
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
            items: featuredItems,
          })
        )}
      />

      <div className="mx-auto max-w-[1360px] px-4 pb-20 pt-6 md:px-[clamp(16px,4vw,52px)] md:pt-8">
        <LiveTvHero title={entry.h1} subtitle={HERO_SUBTITLE} />
        <LiveTvDiscovery
          facets={facets}
          initialItems={initial.items}
          initialTotal={initial.total}
          pageSize={PAGE_SIZE}
        />
      </div>
    </PublicShell>
  );
}
