import "server-only";
import { env } from "./env";

/**
 * The Shopify Admin GraphQL API, with either credential:
 *   SHOPIFY_ADMIN_TOKEN                          a fixed Admin API token (older custom apps), or
 *   SHOPIFY_CLIENT_ID + SHOPIFY_CLIENT_SECRET    a Dev Dashboard app, exchanged for a 24-hour token
 *                                                (client credentials grant) and renewed before it lapses.
 */

const domain = () => (env().SHOPIFY_STORE_DOMAIN ?? "").replace(/^https?:\/\//, "").replace(/\/.*$/, "");

export const shopifyConnected = () => {
  const e = env();
  return Boolean(e.SHOPIFY_STORE_DOMAIN && (e.SHOPIFY_ADMIN_TOKEN || (e.SHOPIFY_CLIENT_ID && e.SHOPIFY_CLIENT_SECRET)));
};

let cached: { token: string; until: number; scopes: string } | null = null;

/** Exported for tests. */
export function resetShopifyToken() {
  cached = null;
}

async function token(): Promise<{ token: string; scopes?: string }> {
  const e = env();
  if (e.SHOPIFY_ADMIN_TOKEN) return { token: e.SHOPIFY_ADMIN_TOKEN };
  if (cached && cached.until > Date.now()) return cached;
  const res = await fetch(`https://${domain()}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: e.SHOPIFY_CLIENT_ID, client_secret: e.SHOPIFY_CLIENT_SECRET, grant_type: "client_credentials" }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; scope?: string; error_description?: string; error?: string };
  if (!res.ok || !body.access_token) throw new Error(`Shopify sign-in failed (${res.status}): ${body.error_description ?? body.error ?? "check SHOPIFY_CLIENT_ID and SHOPIFY_CLIENT_SECRET"}`);
  // Renew 10 minutes early.
  cached = { token: body.access_token, until: Date.now() + Math.max(60, (body.expires_in ?? 86_400) - 600) * 1000, scopes: body.scope ?? "" };
  return cached;
}

/** The scopes the app was granted, when it signs in with client credentials. */
export async function shopifyScopes(): Promise<string | undefined> {
  return (await token()).scopes;
}

export class ShopifyError extends Error {
  constructor(
    message: string,
    /** ACCESS_DENIED when the app isn't approved for protected customer data, or lacks a scope. */
    readonly code?: string,
  ) {
    super(message);
  }
}

type GqlError = { message: string; extensions?: { code?: string } };

/** Run a query. Throws ShopifyError when Shopify reports errors (data that came back with them is ignored). */
export async function shopifyGql<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const { token: t } = await token();
  const res = await fetch(`https://${domain()}/admin/api/${env().SHOPIFY_API_VERSION}/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": t },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(20_000),
  });
  if (res.status === 401 && !env().SHOPIFY_ADMIN_TOKEN) resetShopifyToken();
  const body = (await res.json().catch(() => ({}))) as { data?: T; errors?: GqlError[] | string };
  if (!res.ok || body.errors) {
    const errs = typeof body.errors === "string" ? [{ message: body.errors }] : (body.errors ?? []);
    throw new ShopifyError(`Shopify ${res.status}: ${errs.map((x) => x.message).join("; ") || "request failed"}`, errs[0]?.extensions?.code);
  }
  return body.data as T;
}
