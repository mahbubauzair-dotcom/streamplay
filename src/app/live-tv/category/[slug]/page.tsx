import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicShell, PageIntro, CardGrid, PosterCard, SectionNote, GridWrap } from "@/components/public/public-shell";
import { buildRegistry, findCategoryEntry, getChannelRecord, categoryLabel } from "@/lib/seo/registry";
import { absoluteUrl } from "@/lib/seo/site";
import { breadcrumbLd, jsonLdScript } from "@/lib/seo/jsonld";

export const revalidate = 3600;

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const entry = findCategoryEntry(slug);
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
      images: [{ url: "/brand/og.jpg", width: 1200, height: 630 }],
      type: "website",
    },
  };
}

export default async function CategoryPage({ params }: Params) {
  const { slug } = await params;
  const entry = findCategoryEntry(slug);
  if (!entry) notFound();
  const key = entry.categoryKey!;
  const members = buildRegistry()
    .channels.filter((e) => getChannelRecord(e.channelId!)?.categories.includes(key))
    .slice(0, 96);
  const total = buildRegistry().channels.filter((e) =>
    getChannelRecord(e.channelId!)?.categories.includes(key)
  ).length;

  return (
    <PublicShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdScript(
        breadcrumbLd([
          { name: "Home", url: absoluteUrl("/") },
          { name: "Live TV", url: absoluteUrl("/live-tv/") },
          { name: entry.h1, url: entry.canonical },
        ])
      )} />
      <PageIntro
        h1={entry.h1}
        backHref="/live-tv/"
        crumbs={[
          { name: "Home", href: "/" },
          { name: "Live TV", href: "/live-tv/" },
          { name: categoryLabel(key), href: entry.url },
        ]}
        lede={
          <>
            {total.toLocaleString("en-US")} verified {categoryLabel(key)} live channels on
            StreamPlay. Channel profiles include category, country and verification status — watch
            any channel live inside the{" "}
            <a className="underline underline-offset-2 hover:text-white" href="/#/browse">
              StreamPlay app
            </a>
            .
          </>
        }
      />
      <GridWrap>
        <CardGrid>
          {members.map((e) => (
            <PosterCard key={e.slug} href={e.url} title={e.h1} img={e.ogImage} />
          ))}
        </CardGrid>
        <SectionNote>
          {total > members.length
            ? `Showing the first ${members.length} of ${total.toLocaleString("en-US")} verified channels in this category — the full list is available in the app.`
            : `All ${total.toLocaleString("en-US")} verified channels in this category are shown.`}{" "}
          Programme schedules are not published on this page.
        </SectionNote>
      </GridWrap>
    </PublicShell>
  );
}
