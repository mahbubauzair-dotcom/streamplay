import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PublicShell, BackLink, CardGrid, PosterCard, SectionNote, GridWrap } from "@/components/public/public-shell";
import { buildRegistry, findMovieEntry, getMovieRecord } from "@/lib/seo/registry";
import { detailPageMetadata } from "@/lib/seo/effective-metadata";
import { absoluteUrl } from "@/lib/seo/site";
import { breadcrumbLd, jsonLdScript, movieLd } from "@/lib/seo/jsonld";

export const revalidate = 3600;

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const entry = findMovieEntry(slug);
  if (!entry) return { robots: { index: false, follow: false } };
  return detailPageMetadata(entry, "video.movie");
}

function eraLabel(cat: string): string | null {
  return /^\d{4}/.test(cat.trim()) ? `Released ${cat.replace(/^(\d{4})-(\d{4})$/, "$1–$2")}` : null;
}

export default async function MovieDetailPage({ params }: Params) {
  const { slug } = await params;
  const entry = findMovieEntry(slug);
  if (!entry) notFound();
  const movie = getMovieRecord(entry.movieId!);
  if (!movie) notFound();

  const year = movie.year;
  const genre = movie.cat && !/^\d{4}/.test(movie.cat.trim()) ? movie.cat : eraLabel(movie.cat);
  const facts: { label: string; value: string }[] = [
    ...(year ? [{ label: "Release year", value: String(year) }] : []),
    ...(genre ? [{ label: movie.cat && !/^\d{4}/.test(movie.cat.trim()) ? "Category" : "Release window", value: genre }] : []),
    ...(movie.lang ? [{ label: "Audio language", value: movie.lang }] : []),
    ...(movie.quality ? [{ label: "Streaming quality", value: movie.quality }] : []),
    { label: "Container", value: movie.ext.toUpperCase() },
  ];
  const related = buildRegistry()
    .movies.filter((m) => m.slug !== entry.slug)
    .sort((a, b) => a.title.localeCompare(b.title))
    .slice(0, 12);

  return (
    <PublicShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdScript(
        breadcrumbLd([
          { name: "Home", url: absoluteUrl("/") },
          { name: "Movies", url: absoluteUrl("/movies/") },
          { name: entry.h1, url: entry.canonical },
        ])
      )} />
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdScript(
        movieLd({
          name: movie.name,
          year,
          description: entry.description,
          image: entry.ogImage,
          url: entry.canonical,
          genre: movie.cat && !/^\d{4}/.test(movie.cat.trim()) ? movie.cat : null,
        })
      )} />
      <div className="mx-auto max-w-[1100px] px-5 pb-20 pt-10 md:px-12">
        <BackLink href="/movies/" />
        <nav aria-label="Breadcrumb" className="mb-6 text-xs text-white/50">
          <ol className="flex flex-wrap items-center gap-1.5">
            <li><Link href="/" className="hover:text-white">Home</Link></li>
            <li aria-hidden>/</li>
            <li><Link href="/movies/" className="hover:text-white">Movies</Link></li>
            <li aria-hidden>/</li>
            <li aria-current="page" className="text-white/80">{entry.h1}</li>
          </ol>
        </nav>

        <div className="flex flex-col gap-8 md:flex-row">
          <div className="w-full max-w-[260px] shrink-0">
            {entry.ogImage ? (
              <img
                src={entry.ogImage}
                alt={`${movie.name} poster`}
                className="w-full rounded-2xl ring-1 ring-white/10"
                loading="eager"
              />
            ) : (
              <div className="flex aspect-[2/3] w-full items-center justify-center rounded-2xl bg-white/5 text-white/25 ring-1 ring-white/10">StreamPlay</div>
            )}
            <a
              href={`/#/movie/${movie.id}`}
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
              {facts.map((f) => (
                <div key={f.label}>
                  <dt className="text-[11px] uppercase tracking-wider text-white/40">{f.label}</dt>
                  <dd className="mt-0.5 font-medium text-white/85">{f.value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-6 text-xs leading-relaxed text-white/40">
              Details are generated from verified catalog fields. Playback runs inside the StreamPlay
              app — press “Watch on StreamPlay” to open this movie in the player.
            </p>
          </div>
        </div>

        <h2 className="mb-4 mt-14 text-lg font-bold tracking-tight">More movies</h2>
      </div>
      <GridWrap>
        <CardGrid>
          {related.map((e) => (
            <PosterCard key={e.slug} href={e.url} title={e.h1} img={e.ogImage} />
          ))}
        </CardGrid>
        <SectionNote>
          <Link href="/movies/" className="underline underline-offset-2 hover:text-white">
            Browse all featured movies
          </Link>
        </SectionNote>
      </GridWrap>
    </PublicShell>
  );
}
