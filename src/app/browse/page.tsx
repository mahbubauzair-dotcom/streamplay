import type { Metadata } from "next";
import Link from "next/link";
import { PublicShell, PageIntro, PosterCard, SectionNote } from "@/components/public/public-shell";
import { buildRegistry, getChannelRecord, type RegistryEntry } from "@/lib/seo/registry";
import { absoluteUrl } from "@/lib/seo/site";
import { breadcrumbLd, jsonLdScript } from "@/lib/seo/jsonld";

export const revalidate = 3600;

const ENTRY_INDEX = 4; // /browse/ landing in registry.landings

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
  const firstAlpha = letters.find((l) => l !== "#") ?? "A";
  const lastAlpha = [...letters].reverse().find((l) => l !== "#") ?? "Z";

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
            The complete StreamPlay live TV directory — all{" "}
            {reg.counts.channelsEligible.toLocaleString("en-US")} verified channels with full
            profiles, from {firstAlpha} to {lastAlpha}. Every entry links to a channel profile;
            playback and the filterable discovery experience live in the{" "}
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
