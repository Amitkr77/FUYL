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

describe("linesOf", () => {
  it("splits the order's commission base across products by their discounted price", async () => {
    const { linesOf } = await import("./shopify");
    const lines = linesOf(
      [
        { title: "FUYL COMPLETE+ - 30 sachets", quantity: 1, price: "1500.00", discount_allocations: [{ amount: "150.00" }] },
        { title: "FUYL SHAKER BOTTLE", quantity: 2, price: "225.00", discount_allocations: [] },
        { title: "Gift wrap", quantity: 1, price: "0.00" },
      ],
      1530,
    );
    expect(lines.map((l) => [l.product, l.units, l.netValue])).toEqual([
      ["complete", 1, 1147],
      ["shaker", 2, 383],
      [undefined, 1, 0],
    ]);
  });
});
