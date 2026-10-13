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
