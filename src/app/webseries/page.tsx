import type { Metadata } from "next";
import { PublicShell, PageIntro, CardGrid, PosterCard, SectionNote, GridWrap } from "@/components/public/public-shell";
import { buildRegistry, featuredSeriesEntries } from "@/lib/seo/registry";
import { absoluteUrl } from "@/lib/seo/site";
import { breadcrumbLd, jsonLdScript } from "@/lib/seo/jsonld";

export const revalidate = 3600;

const ENTRY_INDEX = 2; // /webseries/ landing in registry.landings

export async function generateMetadata(): Promise<Metadata> {
  const entry = buildRegistry().landings[ENTRY_INDEX];
  return {
    title: entry.title,
    description: entry.description,
    alternates: { canonical: entry.canonical },
    openGraph: {
      title: entry.title,
      description: entry.description,
      url: entry.canonical,
      siteName: "StreamPlay",
      images: [{ url: "/brand/og.jpg", width: 1200, height: 630 }],
      type: "website",
    },
  };
}

export default function WebseriesPage() {
  const reg = buildRegistry();
  const entry = reg.landings[ENTRY_INDEX];
  // English/Latin-script titles first, largest catalogs first — the previous
  // Z→A sort surfaced CJK/Arabic originals at the top of the wall.
  const featured = featuredSeriesEntries(reg.series);

  return (
    <PublicShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdScript(
        breadcrumbLd([
          { name: "Home", url: absoluteUrl("/") },
          { name: "Webseries", url: entry.canonical },
        ])
      )} />
      <PageIntro
        h1={entry.h1}
        crumbs={[{ name: "Home", href: "/" }, { name: "Webseries", href: "/webseries/" }]}
        lede={
          <>
            Discover {reg.counts.seriesEligible.toLocaleString("en-US")} TV series from the
            StreamPlay catalog with full episode information — season counts and episode lists come
            straight from the catalog. Browse every show inside the{" "}
            <a className="underline underline-offset-2 hover:text-white" href="/#/series">
              StreamPlay app
            </a>
            .
          </>
        }
      />
      <GridWrap>
        <CardGrid>
          {featured.map((e) => (
            <PosterCard
              key={e.slug}
              href={e.url}
              title={e.h1}
              sub={e.eps != null ? `${e.eps} episode${e.eps === 1 ? "" : "s"}` : undefined}
              img={e.ogImage}
            />
          ))}
        </CardGrid>
        <SectionNote>
          Series information is generated from verified catalog fields (title, release year,
          languages, episode and season counts, artwork). Episode availability inside the player may
          vary — check the show page in the app for the current list.
        </SectionNote>
      </GridWrap>
    </PublicShell>
  );
}
