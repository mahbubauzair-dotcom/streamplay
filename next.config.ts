import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Vercel/serverless: the catalog API routes read data/*.json from disk at
  // runtime — explicitly include them in the traced function bundle.
  outputFileTracingIncludes: {
    "/api/**/*": ["./data/**/*"],
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
  // allow the sandbox preview origin to load dev assets without warnings
  allowedDevOrigins: ["*.space-z.ai"],
};

export default nextConfig;
