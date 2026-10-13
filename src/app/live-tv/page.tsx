import type { Metadata } from "next";
import Link from "next/link";
import { PublicShell, PageIntro, CardGrid, PosterCard, SectionNote, GridWrap } from "@/components/public/public-shell";
import { buildRegistry, categoryLabel, getChannelRecord } from "@/lib/seo/registry";
import { absoluteUrl } from "@/lib/seo/site";
import { breadcrumbLd, jsonLdScript } from "@/lib/seo/jsonld";

export const revalidate = 3600;

const ENTRY_INDEX = 3; // /live-tv/ landing in registry.landings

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

export default function LiveTvPage() {
  const reg = buildRegistry();
  const entry = reg.landings[ENTRY_INDEX];
  const featured = reg.channels.slice(0, 48);

  return (
    <PublicShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdScript(
        breadcrumbLd([
          { name: "Home", url: absoluteUrl("/") },
          { name: "Live TV", url: entry.canonical },
        ])
      )} />
      <PageIntro
        h1={entry.h1}
        crumbs={[{ name: "Home", href: "/" }, { name: "Live TV", href: "/live-tv/" }]}
        lede={
          <>
            Explore the StreamPlay live TV directory — {reg.counts.channelsTotal.toLocaleString("en-US")}{" "}
            channels, including {reg.counts.channelsEligible.toLocaleString("en-US")} verified channels
            with full profiles below. Watch everything live inside the{" "}
            <a className="underline underline-offset-2 hover:text-white" href="/#/browse">
              StreamPlay app
            </a>
            .
          </>
        }
      />
      <GridWrap>
        <div className="mx-auto max-w-[1360px] px-5 md:px-12">
          <h2 className="mb-4 text-lg font-bold tracking-tight">Browse by category</h2>
          <div className="flex flex-wrap gap-2">
            {reg.categories.map((c) => (
              <Link
                key={c.slug}
                href={c.url}
                className="rounded-full border border-white/10 bg-white/5 px-3.5 py-1.5 text-xs font-medium text-white/75 transition-colors hover:border-[#E5093A]/50 hover:text-white"
              >
                {categoryLabel(c.categoryKey!)}
              </Link>
            ))}
          </div>
        </div>
        <CardGrid>
          {featured.map((e) => {
            const ch = getChannelRecord(e.channelId!);
            return (
              <PosterCard
                key={e.slug}
                href={e.url}
                title={e.h1}
                sub={ch?.categories.map(categoryLabel).slice(0, 2).join(" · ") || undefined}
                img={e.ogImage}
              />
            );
          })}
        </CardGrid>
        <SectionNote>
          Channel profiles are built from verified catalog fields (name, category, country,
          verification status and artwork). StreamPlay lists free, publicly available channels;
          playback happens inside the app. Programme schedules are not published on this page.
        </SectionNote>
      </GridWrap>
    </PublicShell>
  );
}
