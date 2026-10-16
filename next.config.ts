import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Canonical public SEO URLs are the SLASH form (/movies/, /movies/slug/ …).
  // skipTrailingSlashRedirect stops Next from auto-308ing slash requests to
  // the non-slash route path, so BOTH forms resolve:
  //   - /movies/ and /movies/slug/ serve the page (canonical slash form)
  //   - /movies  and /movies/slug   also serve the page natively
  // Every page emits a self-referencing canonical to the slash form and the
  // sitemap lists only slash URLs, so signals consolidate there.
  // (A 308 from the bare form is impossible: Next strips trailing slashes
  // from redirect destinations — config and middleware alike — when
  // trailingSlash is false, which would create redirect loops.)
  skipTrailingSlashRedirect: true,
  // Google site verification: HTML-file verification wants a file at the
  // domain root named google<TOKEN>.html. Tokens managed by the owner in the
  // SEO panel are served dynamically; the rewrite forwards exactly that
  // filename shape to the verification route (strict character class, no
  // path traversal possible). A static public/google*.html still wins for
  // its own name.
  async rewrites() {
    return [
      {
        source: "/:file(google[a-zA-Z0-9_-]+\\.html)",
        destination: "/api/admin/seo/google-verify?file=:file",
      },
    ];
  },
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
