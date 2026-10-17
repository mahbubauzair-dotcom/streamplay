import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/seo/site";

export const revalidate = 3600;

/**
 * Dynamic robots.txt (replaces the old static public/robots.txt).
 *
 * Public catalogue surface (/, /movies/, /webseries/, /live-tv/, detail
 * pages, legal pages) is fully crawlable. Disallowed paths are the ones the
 * site NEVER wants in search results or crawl budgets:
 *
 *   /api/        JSON endpoints, no HTML content
 *   /auth/       OAuth return hop (no content)
 *   /admin       operator admin shell + /admin/seo, /admin/streams, /admin/iptv
 *   /watch/      player deep links (app shell; canonical lives on clean routes)
 *   /movie/      player deep links for movies (canonical → /movies/…)
 *   /show/       player deep links for series (canonical → /webseries/…)
 *   /favorites   private My List screen
 *
 * Prefix rules use trailing slashes so /movie/ never matches /movies/….
 * The sitemap directive points crawlers at the registry-driven /sitemap.xml.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/", "/auth/", "/admin", "/watch/", "/movie/", "/show/", "/favorites"],
      },
    ],
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
