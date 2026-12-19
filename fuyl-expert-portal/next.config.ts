import type { NextConfig } from "next";

// Vercel functions accept request bodies up to 4.5 MB, so uploads are capped lower there.
const onVercel = Boolean(process.env.VERCEL);

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_DOC_LIMIT_MB: onVercel ? "4" : "10",
    NEXT_PUBLIC_CONTENT_LIMIT_MB: onVercel ? "4" : "50",
  },
  // The sidebar's Sign out button sits bottom-left, where the dev badge goes by default.
  devIndicators: { position: "bottom-right" },
  cacheComponents: true,
  experimental: {
    // Documents are up to 10 MB and content (short videos) up to 50 MB; Server Actions default to 1 MB.
    serverActions: { bodySizeLimit: "52mb" },
    proxyClientMaxBodySize: "52mb",
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
