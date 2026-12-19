/** Upload limits in MB, set at build time in next.config.ts (lower on Vercel, which caps request bodies at 4.5 MB). */
export const DOC_LIMIT_MB = Number(process.env.NEXT_PUBLIC_DOC_LIMIT_MB ?? 10);
export const CONTENT_LIMIT_MB = Number(process.env.NEXT_PUBLIC_CONTENT_LIMIT_MB ?? 50);
