import "server-only";
import { headers } from "next/headers";
import { connectDB } from "./db";
import { RateLimitModel } from "./models";

/**
 * Fixed-window limiter in memory. Only counts requests that reach this server
 * instance, so on Vercel prefer rateLimitShared.
 */
const buckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(key: string, limit: number, windowMs: number): { ok: boolean; retryAfter: number } {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    if (buckets.size > 10_000) for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
    return { ok: true, retryAfter: 0 };
  }
  b.count++;
  return { ok: b.count <= limit, retryAfter: Math.ceil((b.resetAt - now) / 1000) };
}

/**
 * Fixed-window limiter shared by every server instance, kept in MongoDB
 * (`rate_limits`, removed by a TTL index when the window ends). One atomic
 * update counts the request and starts a new window when the old one is over.
 * If the database can't be reached it falls back to the in-memory limiter, so
 * a database hiccup never locks everyone out.
 */
export async function rateLimitShared(key: string, limit: number, windowMs: number): Promise<{ ok: boolean; retryAfter: number }> {
  const now = new Date();
  try {
    await connectDB();
    const expired = { $or: [{ $eq: [{ $type: "$expiresAt" }, "missing"] }, { $lte: ["$expiresAt", now] }] };
    const doc = await RateLimitModel.collection.findOneAndUpdate(
      { _id: key } as never,
      [
        {
          $set: {
            count: { $cond: [expired, 1, { $add: ["$count", 1] }] },
            expiresAt: { $cond: [expired, new Date(now.getTime() + windowMs), "$expiresAt"] },
          },
        },
      ],
      { upsert: true, returnDocument: "after" },
    );
    if (!doc) return { ok: true, retryAfter: 0 };
    const resetAt = new Date(doc.expiresAt as Date).getTime();
    return { ok: (doc.count as number) <= limit, retryAfter: Math.max(0, Math.ceil((resetAt - now.getTime()) / 1000)) };
  } catch (err) {
    console.error("[rate-limit] shared limiter unavailable, using in-memory", err);
    return rateLimit(key, limit, windowMs);
  }
}

export async function requestMeta(): Promise<{ ip: string; userAgent: string }> {
  const h = await headers();
  return {
    ip: (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "unknown").trim(),
    userAgent: (h.get("user-agent") ?? "").slice(0, 300),
  };
}
