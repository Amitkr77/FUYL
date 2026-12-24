import type { MetadataRoute } from "next";

/** Public pages may be indexed; signed-in areas, admin and private links may not. */
export default function robots(): MetadataRoute.Robots {
  const demo = /^(1|true|yes)$/i.test(process.env.DEMO_MODE ?? "");
  if (demo) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/book", "/join", "/help"],
      disallow: ["/experts", "/admin", "/api", "/dashboard", "/consultations", "/earnings", "/recommend", "/content", "/profile", "/booking", "/feedback", "/go", "/verify-email", "/agreement"],
    },
  };
}
