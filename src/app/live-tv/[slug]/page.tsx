import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PublicShell, CardGrid, PosterCard, SectionNote, GridWrap } from "@/components/public/public-shell";
import { buildRegistry, findChannelEntry, getChannelRecord, categoryLabel } from "@/lib/seo/registry";
import { absoluteUrl } from "@/lib/seo/site";
import { breadcrumbLd, jsonLdScript } from "@/lib/seo/jsonld";

export const revalidate = 3600;

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const entry = findChannelEntry(slug);
  if (!entry) return { robots: { index: false, follow: false } };
  return {
    title: entry.title,
    description: entry.description,
    alternates: { canonical: entry.canonical },
    openGraph: {
      title: entry.title,
      description: entry.description,
      url: entry.canonical,
      siteName: "StreamPlay",
      ...(entry.ogImage ? { images: [{ url: entry.ogImage }] } : {}),
      type: "website",
    },
  };
}

export default async function ChannelDetailPage({ params }: Params) {
  const { slug } = await params;
  const entry = findChannelEntry(slug);
  if (!entry) notFound();
  const ch = getChannelRecord(entry.channelId!);
  if (!ch) notFound();

  const facts: { label: string; value: string }[] = [
    ...(ch.categories.length ? [{ label: "Categories", value: ch.categories.map(categoryLabel).join(", ") }] : []),
    ...(ch.country ? [{ label: "Country", value: ch.country.toUpperCase() }] : []),
    ...(ch.quality ? [{ label: "Stream quality", value: ch.quality }] : []),
    { label: "Verification", value: ch.verified === 1 ? "Verified free channel" : "Listed channel" },
  ];

  // related = other verified channels sharing the first category
  const relatedEntries = ch.categories.length
    ? buildRegistry()
        .channels.filter((e) => {
          if (e.channelId === ch.id) return false;
          const rec = getChannelRecord(e.channelId!);
          return rec?.categories.includes(ch.categories[0]) ?? false;
        })
        .slice(0, 12)
    : buildRegistry().channels.filter((e) => e.channelId !== ch.id).slice(0, 12);

  return (
    <PublicShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdScript(
        breadcrumbLd([
          { name: "Home", url: absoluteUrl("/") },
          { name: "Live TV", url: absoluteUrl("/live-tv/") },
          { name: entry.h1, url: entry.canonical },
        ])
      )} />
      <div className="mx-auto max-w-[1100px] px-5 pb-20 pt-10 md:px-12">
        <nav aria-label="Breadcrumb" className="mb-6 text-xs text-white/50">
          <ol className="flex flex-wrap items-center gap-1.5">
            <li><Link href="/" className="hover:text-white">Home</Link></li>
            <li aria-hidden>/</li>
            <li><Link href="/live-tv/" className="hover:text-white">Live TV</Link></li>
            <li aria-hidden>/</li>
            <li aria-current="page" className="text-white/80">{entry.h1}</li>
          </ol>
        </nav>

        <div className="flex flex-col gap-8 md:flex-row">
          <div className="w-full max-w-[260px] shrink-0">
            <div className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-2xl bg-white/5 p-8 ring-1 ring-white/10">
              {entry.ogImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={entry.ogImage} alt={`${ch.name} logo`} className="max-h-full max-w-full object-contain" loading="eager" />
              ) : (
                <span className="text-2xl text-white/25">StreamPlay</span>
              )}
            </div>
            <a
              href={`/#/watch/${ch.id}`}
              className="mt-5 flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#E5093A] to-[#C20442] px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-rose-950/50 transition-transform hover:scale-[1.03] active:scale-95"
            >
              <span aria-hidden>●</span> Watch Live on StreamPlay
            </a>
          </div>

          <div className="min-w-0 flex-1">
            <h1 className="text-[32px] font-bold leading-[1.15] tracking-[-0.8px] max-[760px]:text-[26px]">{entry.h1}</h1>
            <p className="mt-4 max-w-[640px] text-sm leading-[1.8] text-white/65">{entry.description}</p>
            <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
              {facts.map((f) => (
                <div key={f.label}>
                  <dt className="text-[11px] uppercase tracking-wider text-white/40">{f.label}</dt>
                  <dd className="mt-0.5 font-medium text-white/85">{f.value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-6 text-xs leading-relaxed text-white/40">
              Channel information is generated from verified catalog fields. StreamPlay lists free,
              publicly available channels and never publishes underlying stream sources on this
              page. Playback runs inside the StreamPlay app.
            </p>
          </div>
        </div>

        <h2 className="mb-4 mt-14 text-lg font-bold tracking-tight">Related channels</h2>
      </div>
      <GridWrap>
        <CardGrid>
          {relatedEntries.map((e) => (
            <PosterCard key={e.slug} href={e.url} title={e.h1} img={e.ogImage} />
          ))}
        </CardGrid>
        <SectionNote>
          <Link href="/live-tv/" className="underline underline-offset-2 hover:text-white">
            Browse all verified live TV channels
          </Link>
        </SectionNote>
      </GridWrap>
    </PublicShell>
  );
}
