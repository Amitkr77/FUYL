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
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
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
