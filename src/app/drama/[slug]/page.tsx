import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PublicShell, BackLink, CardGrid, PosterCard, SectionNote, GridWrap } from "@/components/public/public-shell";
import { buildRegistry, findDramaEntry, type RegistryEntry } from "@/lib/seo/registry";
import { detailPageMetadata } from "@/lib/seo/effective-metadata";
import { getSeriesDetail } from "@/lib/zeo";
import { absoluteUrl } from "@/lib/seo/site";
import { breadcrumbLd, jsonLdScript, tvSeriesLd } from "@/lib/seo/jsonld";

export const revalidate = 3600;

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const entry = findDramaEntry(slug);
  if (!entry) return { robots: { index: false, follow: false } };
  return detailPageMetadata(entry, "video.tv_show");
}

/**
 * Drama detail page — serves the drama-exclusive catalog records (mostly
 * yearless daily soaps that do not qualify for /webseries/ URLs). Same
 * structure and data source as the webseries detail page: real season and
 * episode lists from the catalog, honesty-first metadata.
 */
export default async function DramaDetailPage({ params }: Params) {
  const { slug } = await params;
  const entry = findDramaEntry(slug);
  if (!entry) notFound();
  const detail = getSeriesDetail(entry.seriesId!);
  if (!detail) notFound();
  const { series, episodes } = detail;
  const seasonMap = new Map<number, typeof episodes>();
  for (const ep of episodes) {
    seasonMap.set(ep.season, [...(seasonMap.get(ep.season) ?? []), ep]);
  }
  const seasons = [...seasonMap.entries()].sort((a, b) => a[0] - b[0]);
  const related: RegistryEntry[] = [
    ...buildRegistry().dramaTiers.dailySoaps,
    ...buildRegistry().dramaTiers.hindiShows,
    ...buildRegistry().dramaTiers.pakistani,
  ]
    .filter((e) => e.slug !== entry.slug)
    .slice(0, 12);

  return (
    <PublicShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdScript(
        breadcrumbLd([
          { name: "Home", url: absoluteUrl("/") },
          { name: "Drama", url: absoluteUrl("/drama/") },
          { name: entry.h1, url: entry.canonical },
        ])
      )} />
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdScript(
        tvSeriesLd({
          name: series.name,
          description: entry.description,
          image: entry.ogImage,
          url: entry.canonical,
          numberOfEpisodes: series.eps,
        })
      )} />
      <div className="mx-auto max-w-[1100px] px-5 pb-20 pt-10 md:px-12">
        <BackLink href="/drama/" />
        <nav aria-label="Breadcrumb" className="mb-6 text-xs text-white/50">
          <ol className="flex flex-wrap items-center gap-1.5">
            <li><Link href="/" className="hover:text-white">Home</Link></li>
            <li aria-hidden>/</li>
            <li><Link href="/drama/" className="hover:text-white">Drama</Link></li>
            <li aria-hidden>/</li>
            <li aria-current="page" className="text-white/80">{entry.h1}</li>
          </ol>
        </nav>

        <div className="flex flex-col gap-8 md:flex-row">
          <div className="w-full max-w-[260px] shrink-0">
            {entry.ogImage ? (
              <img
                src={entry.ogImage}
                alt={`${series.name} poster`}
                className="w-full rounded-2xl ring-1 ring-white/10"
                loading="eager"
              />
            ) : (
              <div className="flex aspect-[2/3] w-full items-center justify-center rounded-2xl bg-white/5 text-white/25 ring-1 ring-white/10">StreamPlay</div>
            )}
            <a
              href={`/#/show/${series.id}`}
              className="mt-5 flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#E5093A] to-[#C20442] px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-rose-950/50 transition-transform hover:scale-[1.03] active:scale-95"
            >
              ▶ Watch on StreamPlay
            </a>
          </div>

          <div className="min-w-0 flex-1">
            <h1 className="text-[32px] font-bold leading-[1.15] tracking-[-0.8px] max-[760px]:text-[26px]">{entry.h1}</h1>
            <p className="mt-4 max-w-[640px] text-sm leading-[1.8] text-white/65">{entry.description}</p>
            {entry.tmdbOverview && (
              <div className="mt-6 max-w-[640px]">
                <h2 className="text-sm font-semibold text-white/80">Overview</h2>
                <p className="mt-2 text-sm leading-[1.8] text-white/65">{entry.tmdbOverview}</p>
                <p className="mt-2 text-[11px] text-white/35">
                  Synopsis provided by TMDB (themoviedb.org). This product uses the TMDB API but is not endorsed or certified by TMDB.
                </p>
              </div>
            )}
            <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
              {series.year ? (
                <div>
                  <dt className="text-[11px] uppercase tracking-wider text-white/40">Release year</dt>
                  <dd className="mt-0.5 font-medium text-white/85">{series.year}</dd>
                </div>
              ) : null}
              <div>
                <dt className="text-[11px] uppercase tracking-wider text-white/40">Seasons</dt>
                <dd className="mt-0.5 font-medium text-white/85">{seasons.length}</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wider text-white/40">Episodes</dt>
                <dd className="mt-0.5 font-medium text-white/85">{series.eps}</dd>
              </div>
              {series.langs ? (
                <div>
                  <dt className="text-[11px] uppercase tracking-wider text-white/40">Languages</dt>
                  <dd className="mt-0.5 font-medium text-white/85">{series.langs}</dd>
                </div>
              ) : null}
            </dl>
            <p className="mt-6 text-xs leading-relaxed text-white/40">
              Episode information comes from the StreamPlay catalog. Availability of individual
              episodes inside the player may vary.
            </p>
          </div>
        </div>

        <h2 className="mb-6 mt-14 text-lg font-bold tracking-tight">Episodes</h2>
        <div className="space-y-8">
          {seasons.map(([season, eps]) => (
            <section key={season} aria-label={`Season ${season}`}>
              <h3 className="mb-3 text-sm font-bold uppercase tracking-wider text-white/55">
                Season {season} · {eps.length} episode{eps.length === 1 ? "" : "s"}
              </h3>
              <ol className="divide-y divide-white/5 overflow-hidden rounded-xl ring-1 ring-white/10">
                {eps.map((ep) => (
                  <li key={ep.id} className="flex items-center justify-between gap-4 bg-white/[0.03] px-4 py-2.5 text-sm">
                    <span className="min-w-0 truncate text-white/80">
                      <span className="mr-2 font-mono text-xs text-white/40">
                        S{season}{ep.episode ? `·E${ep.episode}` : ""}
                      </span>
                      {ep.label || `Episode ${ep.episode ?? ""}`}
                    </span>
                    {ep.lang && <span className="shrink-0 text-xs text-white/40">{ep.lang}</span>}
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>

        <h2 className="mb-4 mt-14 text-lg font-bold tracking-tight">More dramas</h2>
      </div>
      <GridWrap>
        <CardGrid>
          {related.map((e) => (
            <PosterCard key={e.slug} href={e.url} title={e.h1} img={e.ogImage} />
          ))}
        </CardGrid>
        <SectionNote>
          <Link href="/drama/" className="underline underline-offset-2 hover:text-white">
            Browse all dramas
          </Link>
        </SectionNote>
      </GridWrap>
    </PublicShell>
  );
}
