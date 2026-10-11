import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
  // allow the sandbox preview origin to load dev assets without warnings
  allowedDevOrigins: ["*.space-z.ai"],
};

export default nextConfig;
