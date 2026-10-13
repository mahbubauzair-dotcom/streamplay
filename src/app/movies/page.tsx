import type { Metadata } from "next";
import { PublicShell, PageIntro, CardGrid, PosterCard, SectionNote, GridWrap } from "@/components/public/public-shell";
import { buildRegistry, getMovieRecord } from "@/lib/seo/registry";
import { absoluteUrl } from "@/lib/seo/site";
import { breadcrumbLd, jsonLdScript } from "@/lib/seo/jsonld";

export const revalidate = 3600;

const ENTRY_INDEX = 1; // /movies/ landing in registry.landings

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

export default function MoviesPage() {
  const reg = buildRegistry();
  const entry = reg.landings[ENTRY_INDEX];
  const featured = [...reg.movies]
    .sort((a, b) => a.title.localeCompare(b.title))
    .slice(0, 48);

  return (
    <PublicShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdScript(
        breadcrumbLd([
          { name: "Home", url: absoluteUrl("/") },
          { name: "Movies", url: entry.canonical },
        ])
      )} />
      <PageIntro
        h1={entry.h1}
        crumbs={[{ name: "Home", href: "/" }, { name: "Movies", href: "/movies/" }]}
        lede={
          <>
            Explore {reg.counts.moviesEligible.toLocaleString("en-US")} featured movies from the
            StreamPlay catalog — every title below has full details, artwork and verified streaming
            quality. The complete library of {reg.counts.moviesTotalGroups.toLocaleString("en-US")}{" "}
            movies is available inside the{" "}
            <a className="underline underline-offset-2 hover:text-white" href="/#/movies">
              StreamPlay app
            </a>
            .
          </>
        }
      />
      <GridWrap>
        <CardGrid>
          {featured.map((e) => {
            const m = getMovieRecord(e.movieId!);
            return (
              <PosterCard
                key={e.slug}
                href={e.url}
                title={e.h1}
                sub={m?.quality ? `${m.quality}${m.lang ? ` · ${m.lang}` : ""}` : undefined}
                img={e.ogImage}
              />
            );
          })}
        </CardGrid>
        <SectionNote>
          Movie details on StreamPlay are generated from verified catalog fields (title, release
          year, category, audio language, streaming quality and artwork). Titles highlighted here
          carry complete quality metadata; playback happens inside the StreamPlay app.
        </SectionNote>
      </GridWrap>
    </PublicShell>
  );
}
