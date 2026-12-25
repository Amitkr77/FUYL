import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ calls: [] as string[], deny: [] as RegExp[], pages: [] as unknown[][], ingested: [] as { kind: string; storeOrderId: string; refundedValue?: number }[] }));

vi.mock("server-only", () => ({}));
vi.mock("./db", () => ({ connectDB: async () => {} }));
vi.mock("./audit", () => ({ audit: async () => {} }));
vi.mock("./models", () => ({ ExpertModel: {}, OrderModel: {} }));
vi.mock("./orders", () => ({
  ingestOrderEvent: async (ev: { kind: string; storeOrderId: string; refundedValue?: number }) => {
    state.ingested.push({ kind: ev.kind, storeOrderId: ev.storeOrderId, refundedValue: ev.refundedValue });
    return ev.kind === "placed" ? { status: "created", expertId: "exp-1" } : { status: "updated" };
  },
}));
vi.mock("./shopify-client", async () => {
  class ShopifyError extends Error {
    constructor(m: string, readonly code?: string) { super(m); }
  }
  return {
    ShopifyError,
    shopifyConnected: () => true,
    shopifyGql: async (query: string) => {
      state.calls.push(query);
      if (state.deny.some((r) => r.test(query))) throw new ShopifyError("denied", "ACCESS_DENIED");
      if (!query.includes("$q")) return { orders: { nodes: [] } };
      const nodes = state.pages.shift() ?? [];
      return { orders: { nodes, pageInfo: { hasNextPage: state.pages.length > 0, endCursor: "c" } } };
    },
  };
});

import { eventsOf, syncShopifyOrders } from "./shopify-orders";

const m = (amount: string) => ({ shopMoney: { amount } });
const order = (over: Record<string, unknown> = {}) => ({
  legacyResourceId: "5001",
  name: "#1001",
  createdAt: "2026-12-01T10:00:00Z",
  cancelledAt: null,
  discountCodes: ["FENRANUPAM10"],
  taxesIncluded: true,
  displayFinancialStatus: "PAID",
  currentSubtotalPriceSet: m("1180"),
  currentTotalTaxSet: m("180"),
  customAttributes: [],
  fulfillments: [],
  refunds: [],
  lineItems: { nodes: [{ title: "FUYL Complete+", quantity: 1, originalUnitPriceSet: m("1311"), discountAllocations: [{ allocatedAmountSet: m("131") }] }] },
  ...over,
});

beforeEach(() => {
  state.calls = [];
  state.deny = [];
  state.pages = [];
  state.ingested = [];
});

describe("eventsOf", () => {
  it("reads a Shopify order like the webhook: value excludes GST, code kept", () => {
    const [placed] = eventsOf(order() as never);
    expect(placed).toMatchObject({ kind: "placed", storeOrderId: "5001", netValue: 1000, code: "FENRANUPAM10", units: 1 });
  });
  it("adds delivered and returned when Shopify says so", () => {
    const evs = eventsOf(order({ fulfillments: [{ displayStatus: "DELIVERED", deliveredAt: "2026-12-04T10:00:00Z", updatedAt: "x" }], cancelledAt: "2026-12-05T10:00:00Z" }) as never);
    expect(evs.map((e) => e.kind)).toEqual(["placed", "delivered", "returned"]);
  });
  it("sums refunded goods across refunds", () => {
    const evs = eventsOf(order({ refunds: [{ createdAt: "2026-12-06T00:00:00Z", refundLineItems: { nodes: [{ subtotalSet: m("300") }] } }, { createdAt: "2026-12-07T00:00:00Z", refundLineItems: { nodes: [{ subtotalSet: m("200") }] } }] }) as never);
    expect(evs.at(-1)).toMatchObject({ kind: "returned", refundedValue: 500 });
  });
});

describe("syncShopifyOrders", () => {
  it("keeps email and phone when only the customer record and addresses are refused", async () => {
    state.deny = [/customer \{/];
    state.pages = [[order()]];
    const r = await syncShopifyOrders({ days: 7 });
    expect(r).toMatchObject({ ok: true, seen: 1, added: 1, credited: 1, limited: false });
    // The readability check, two refused levels, then email + phone + journey.
    expect(state.calls).toHaveLength(4);
    expect(state.calls.at(-1)).toMatch(/email phone customerJourneySummary/);
  });
  it("falls back to order-only fields when contact details are refused too", async () => {
    state.deny = [/customer \{/, /email/];
    state.pages = [[order({ legacyResourceId: "5002", name: "#5002" })]];
    const r = await syncShopifyOrders({ days: 7 });
    expect(r).toMatchObject({ ok: true, seen: 1, limited: true });
  });
  it("treats an empty search as 'not allowed' when a plain read is refused", async () => {
    state.deny = [/orders\(first: 1\)/];
    const r = await syncShopifyOrders({ days: 7 });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/protected customer data/);
  });
  it("explains when Shopify refuses orders entirely", async () => {
    state.deny = [/orders/];
    const r = await syncShopifyOrders({ days: 7 });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/protected customer data/);
  });
});
