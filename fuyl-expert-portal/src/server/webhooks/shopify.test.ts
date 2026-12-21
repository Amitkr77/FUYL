import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { fromShopify } = await import("./shopify");

describe("fromShopify refunds", () => {
  it("ignores refunds with no goods (shipping or an amount only)", () => {
    expect(fromShopify("refunds/create", { order_id: 1, refund_line_items: [] })).toBeNull();
  });
  it("reports the goods value refunded, so ingestion can tell partial from full", () => {
    const ev = fromShopify("refunds/create", { order_id: 7, created_at: "2026-12-20T10:00:00Z", refund_line_items: [{ subtotal: "500.00" }, { subtotal: 249.5 }] });
    expect(ev).toMatchObject({ kind: "returned", storeOrderId: "7", refundedValue: 749.5 });
  });
  it("still reverses a cancelled order in full", () => {
    expect(fromShopify("orders/cancelled", { id: 9, cancelled_at: "2026-12-20T10:00:00Z" })).toMatchObject({ kind: "returned", storeOrderId: "9" });
    expect(fromShopify("orders/cancelled", { id: 9 })).not.toHaveProperty("refundedValue");
  });
});
