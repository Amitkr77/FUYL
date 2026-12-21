import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Shopify client: client-credentials sign-in, token reuse, read-only order counts. */

const original = { ...process.env };
const base = {
  MONGODB_URI: "mongodb://x",
  SESSION_SECRET: "s".repeat(40),
  SHOPIFY_STORE_DOMAIN: "test-store.myshopify.com",
  SHOPIFY_CLIENT_ID: "cid",
  SHOPIFY_CLIENT_SECRET: "csecret",
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function shopify(count = 3) {
  const m = vi.fn(async (url: string) =>
    url.endsWith("/admin/oauth/access_token") ? json({ access_token: "tok1", expires_in: 86399, scope: "read_orders" }) : json({ data: { ordersCount: { count } } }),
  );
  vi.stubGlobal("fetch", m);
  return m;
}

beforeEach(() => {
  vi.resetModules();
  delete (globalThis as { __fuylShopify?: unknown }).__fuylShopify;
  process.env = { ...original, ...base };
});
afterEach(() => {
  process.env = { ...original };
  vi.unstubAllGlobals();
});

describe("Shopify order counts", () => {
  it("signs in with the client credentials grant, then counts orders with the search query", async () => {
    const m = shopify(4);
    const { countOrders } = await import("@/lib/shopify");
    expect(await countOrders("discount_code:FUYLASSESSMENT10")).toBe(4);

    const [tokenUrl, tokenInit] = m.mock.calls[0] as unknown as [string, RequestInit];
    expect(tokenUrl).toBe("https://test-store.myshopify.com/admin/oauth/access_token");
    expect(Object.fromEntries(new URLSearchParams(String(tokenInit.body)))).toEqual({ grant_type: "client_credentials", client_id: "cid", client_secret: "csecret" });

    const [gqlUrl, gqlInit] = m.mock.calls[1] as unknown as [string, RequestInit];
    expect(gqlUrl).toBe("https://test-store.myshopify.com/admin/api/2026-10/graphql.json");
    expect((gqlInit.headers as Record<string, string>)["X-Shopify-Access-Token"]).toBe("tok1");
    const body = JSON.parse(String(gqlInit.body));
    expect(body.query).toContain("ordersCount");
    expect(body.query).not.toMatch(/customer|email|address/i);
    expect(body.variables).toEqual({ q: "discount_code:FUYLASSESSMENT10" });
  });

  it("reuses the token and caches a repeated count", async () => {
    const m = shopify();
    const { countOrders } = await import("@/lib/shopify");
    await countOrders("a");
    await countOrders("b");
    await countOrders("a");
    expect(m.mock.calls.filter(([u]) => String(u).endsWith("/access_token"))).toHaveLength(1);
    expect(m.mock.calls.filter(([u]) => String(u).endsWith("/graphql.json"))).toHaveLength(2);
  });

  it("reports a clear error when Shopify refuses", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ error: "shop_not_permitted" }, 400)));
    const { countOrders } = await import("@/lib/shopify");
    await expect(countOrders("x")).rejects.toThrow(/Shopify sign-in failed \(400: shop_not_permitted\)/);
  });

  it("is off until all three settings are present", async () => {
    delete process.env.SHOPIFY_CLIENT_SECRET;
    const { shopifyConfigured } = await import("@/lib/shopify");
    expect(shopifyConfigured()).toBe(false);
  });
});
