import type { MetadataRoute } from "next";

// StreamPlay is a hash-routed SPA: the only server-rendered URL is "/".
// Hash fragments (#/home, #/watch/...) never reach the server and are
// invalid in sitemap URLs per the sitemap protocol, so the honest
// crawlable surface is exactly one canonical URL.
//
// Env chain mirrors layout.tsx, but defaults to the production domain —
// a sitemap containing localhost or per-deployment URLs would be wrong.
const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://stream.playbeatdigital.store";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: `${siteUrl}/`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 1,
    },
  ];
}
