import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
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
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
  // allow the sandbox preview origin to load dev assets without warnings
  allowedDevOrigins: ["*.space-z.ai"],
};

export default nextConfig;
