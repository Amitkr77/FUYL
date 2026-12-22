import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const base = { MONGODB_URI: "mongodb://x", SESSION_SECRET: "s".repeat(32), PII_ENCRYPTION_KEY: Buffer.alloc(32).toString("base64") };

async function load(extra: Record<string, string>) {
  vi.resetModules();
  vi.unstubAllEnvs();
  for (const [k, v] of Object.entries({ ...base, ...extra })) vi.stubEnv(k, v);
  return import("./env");
}

describe("product links", () => {
  beforeEach(() => vi.unstubAllEnvs());

  it("open the Complete+ product page by default, without a double slash", async () => {
    const { productUrl, productLink } = await load({ STORE_URL: "https://fuyl.in/" });
    expect(productUrl()).toBe("https://fuyl.in/products/fuyl-complete");
    expect(productLink("ananya")).toBe("https://fuyl.in/products/fuyl-complete?ref=ananya");
  });

  it("follow PRODUCT_PATH and encode the ref", async () => {
    const { productLink } = await load({ STORE_URL: "https://fuyl.in", PRODUCT_PATH: "/products/new-thing" });
    expect(productLink("a b")).toBe("https://fuyl.in/products/new-thing?ref=a%20b");
  });
});
