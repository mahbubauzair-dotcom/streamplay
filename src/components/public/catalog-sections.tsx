import { CardGrid, PosterCard } from "@/components/public/public-shell";
import { entryYear, type RegistryEntry } from "@/lib/seo/registry";

/**
 * Shared catalog section for the public landing pages — the building block
 * behind the "New Releases" / "2026 Releases" / "Trending Now" walls that
 * appear across every content page. Server component (no client JS).
 *
 * Entries come straight from the verified catalog via the SEO registry; a
 * section with no qualifying entries renders nothing, so no page ever shows
 * invented content or empty scaffolding.
 */
export function CatalogSection({
  heading,
  blurb,
  entries,
  limit = 24,
  linkHref,
  linkLabel,
  sub,
}: {
  heading: string;
  blurb?: string;
  entries: RegistryEntry[];
  limit?: number;
  linkHref?: string;
  linkLabel?: string;
  sub?: (e: RegistryEntry) => string | undefined;
}) {
  const items = entries.slice(0, limit);
  if (items.length === 0) return null;

  const defaultSub = (e: RegistryEntry): string | undefined => {
    const bits: string[] = [];
    if (e.eps != null) bits.push(`${e.eps.toLocaleString("en-US")} episode${e.eps === 1 ? "" : "s"}`);
    const y = entryYear(e);
    if (y) bits.push(String(y));
    return bits.join(" · ") || undefined;
  };
  const subFn = sub ?? defaultSub;

  return (
    <section aria-label={heading}>
      <div className="mx-auto mb-4 flex max-w-[1360px] flex-wrap items-baseline justify-between gap-2 px-5 md:px-12">
        <h2 className="text-lg font-bold tracking-tight">{heading}</h2>
        {linkHref && linkLabel && (
          <a href={linkHref} className="text-xs text-white/50 transition-colors hover:text-white">
            {linkLabel} →
          </a>
        )}
      </div>
      {blurb && (
        <div className="mx-auto mb-4 max-w-[1360px] px-5 md:px-12">
          <p className="text-xs leading-relaxed text-white/45">{blurb}</p>
        </div>
      )}
      <CardGrid>
        {items.map((e) => (
          <PosterCard key={e.slug ?? e.url} href={e.url} title={e.h1} sub={subFn(e)} img={e.ogImage} />
        ))}
      </CardGrid>
    </section>
  );
}
