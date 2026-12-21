import "server-only";
import { env } from "./env";

/**
 * Read-only Shopify Admin API access for the admin funnel. Uses the client
 * credentials grant: a Dev Dashboard app's ID + secret are swapped for a token
 * that lasts about 24 hours, cached here until shortly before it expires.
 * Only order counts are read; no customer or order details.
 */

const API_VERSION = "2026-10";
const TIMEOUT_MS = 8000;

type Cache = { token?: { value: string; until: number }; counts: Map<string, { n: number; at: number }> };
const cache: Cache = ((globalThis as { __fuylShopify?: Cache }).__fuylShopify ??= { counts: new Map() });

export function shopifyConfigured(): boolean {
  const e = env();
  return Boolean(e.SHOPIFY_STORE_DOMAIN && e.SHOPIFY_CLIENT_ID && e.SHOPIFY_CLIENT_SECRET);
}

async function token(): Promise<string> {
  if (cache.token && cache.token.until > Date.now()) return cache.token.value;
  const e = env();
  const res = await fetch(`https://${e.SHOPIFY_STORE_DOMAIN}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: e.SHOPIFY_CLIENT_ID!, client_secret: e.SHOPIFY_CLIENT_SECRET! }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
  if (!res.ok || !body.access_token) throw new Error(`Shopify sign-in failed (${res.status}${body.error ? `: ${body.error}` : ""})`);
  // Renew 10 minutes early; Shopify says to read expires_in rather than assume 24 hours.
  cache.token = { value: body.access_token, until: Date.now() + Math.max(60, (body.expires_in ?? 3600) - 600) * 1000 };
  return body.access_token;
}

/** Number of orders matching a Shopify order search, e.g. `discount_code:X created_at:>=…`. Cached for a minute. */
export async function countOrders(query: string): Promise<number> {
  const hit = cache.counts.get(query);
  if (hit && Date.now() - hit.at < 60_000) return hit.n;
  const e = env();
  const run = async (t: string) =>
    fetch(`https://${e.SHOPIFY_STORE_DOMAIN}/admin/api/${API_VERSION}/graphql.json`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": t },
      body: JSON.stringify({ query: "query($q: String!) { ordersCount(query: $q, limit: null) { count } }", variables: { q: query } }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  let res = await run(await token());
  if (res.status === 401) {
    cache.token = undefined; // revoked or expired early: one fresh sign-in
    res = await run(await token());
  }
  const body = (await res.json().catch(() => ({}))) as { data?: { ordersCount?: { count: number } }; errors?: { message: string }[] };
  const n = body.data?.ordersCount?.count;
  if (!res.ok || typeof n !== "number") throw new Error(`Shopify order count failed (${res.status}${body.errors?.[0] ? `: ${body.errors[0].message}` : ""})`);
  cache.counts.set(query, { n, at: Date.now() });
  return n;
}
