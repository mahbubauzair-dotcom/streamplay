import "server-only";
import { absoluteUrl } from "./site";

/**
 * JSON-LD builders (spec Part 9). Only properties backed by REAL, visible
 * page data are emitted — no ratings, dates, availability or broadcast
 * claims. All strings are JSON-escaped with "<" neutralized so content can
 * never break out of the <script type="application/ld+json"> block.
 */

function safeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export function jsonLdScript(data: object): { __html: string } {
  return { __html: safeJsonLd(data) };
}

export function websiteLd(): object {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "StreamPlay",
    url: absoluteUrl("/"),
  };
}

export function breadcrumbLd(crumbs: { name: string; url: string }[]): object {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((c, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: c.name,
      item: c.url,
    })),
  };
}

export function movieLd(m: {
  name: string;
  year: number | null;
  description: string;
  image: string | null;
  url: string;
  genre: string | null;
}): object {
  return {
    "@context": "https://schema.org",
    "@type": "Movie",
    name: m.name,
    ...(m.description ? { description: m.description } : {}),
    ...(m.image ? { image: m.image } : {}),
    ...(m.genre ? { genre: m.genre } : {}),
    url: m.url,
  };
}

export function tvSeriesLd(s: {
  name: string;
  description: string;
  image: string | null;
  url: string;
  numberOfEpisodes: number;
}): object {
  return {
    "@context": "https://schema.org",
    "@type": "TVSeries",
    name: s.name,
    ...(s.description ? { description: s.description } : {}),
    ...(s.image ? { image: s.image } : {}),
    numberOfEpisodes: s.numberOfEpisodes, // real count from the catalog
    url: s.url,
  };
}

/**
 * CollectionPage + ItemList for the /live-tv/ discovery landing. The item
 * list contains ONLY channels that exist in the registry (real name, real
 * canonical URL) — the caller resolves eligible featured channels to their
 * public profile routes and omits anything without one.
 */
export function collectionLd(p: {
  name: string;
  description: string;
  url: string;
  items: { name: string; url: string }[];
}): object {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: p.name,
    description: p.description,
    url: p.url,
    isPartOf: { "@type": "WebSite", name: "StreamPlay", url: absoluteUrl("/") },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: p.items.length,
      itemListElement: p.items.map((it, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: it.name,
        url: it.url,
      })),
    },
  };
}
