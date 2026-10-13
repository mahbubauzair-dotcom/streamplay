import type { MetadataRoute } from "next";
import { buildRegistry } from "@/lib/seo/registry";

export const revalidate = 3600;

/**
 * Dynamic sitemap from the SEO content registry (single source of truth).
 * Includes ONLY eligible, canonical public URLs: landings, category pages,
 * eligible movie/series/channel detail pages. Admin, private, API, search,
 * tokenized and non-eligible records are excluded by construction.
 *
 * No lastmod is emitted: the catalog has no trustworthy per-record
 * timestamps, and fabricating "today" for every URL is worse than omitting
 * it (spec Part 7).
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const reg = buildRegistry();
  return reg.all
    .filter((e) => e.indexable)
    .map((e) => ({
      url: e.canonical,
      changeFrequency: e.kind === "landing" ? ("daily" as const) : ("weekly" as const),
      priority: e.kind === "landing" ? 1 : e.kind === "category" ? 0.7 : 0.6,
    }));
}
