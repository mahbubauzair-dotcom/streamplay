import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Public SEO routes control their own trailing-slash behavior via
  // src/middleware.ts (308 to slash form) — disable Next's automatic
  // redirects so the two don't fight (a fixed /movies -> /movies/ -> /movies
  // loop would otherwise be possible).
  skipTrailingSlashRedirect: true,
  // better-sqlite3 (zeo.db data layer) must stay external so the native addon
  // is loaded from node_modules instead of being bundled.
  serverExternalPackages: ["better-sqlite3"],
  // Vercel/serverless: catalog API routes read data files from disk at
  // runtime — explicitly include only what each route family needs.
  outputFileTracingIncludes: {
    "/api/catalog/**/*": ["./data/channels.json", "./data/meta.json"],
    "/api/stream-proxy/**/*": ["./data/channels.json", "./data/meta.json"],
    "/api/logo-proxy/**/*": ["./data/channels.json", "./data/meta.json"],
    "/api/zeo/**/*": ["./data/zeo/zeo.db"],
    // public SEO pages read the same data files server-side
    "/movies/**/*": ["./data/zeo/zeo.db"],
    "/webseries/**/*": ["./data/zeo/zeo.db"],
    "/live-tv/**/*": ["./data/channels.json", "./data/meta.json"],
    "/browse/**/*": ["./data/channels.json", "./data/meta.json"],
    "/sitemap.xml": ["./data/zeo/zeo.db", "./data/channels.json", "./data/meta.json"],
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
  // allow the sandbox preview origin to load dev assets without warnings
  allowedDevOrigins: ["*.space-z.ai"],
};

export default nextConfig;
