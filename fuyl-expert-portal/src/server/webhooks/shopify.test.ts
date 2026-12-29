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

  it("counts a pack as its number of boxes", async () => {
    const { linesOf } = await import("./shopify");
    const lines = linesOf(
      [
        { title: "FUYL Complete+", variant_title: "Pack of 2", quantity: 1, price: "2799.00" },
        { title: "FUYL Complete+", name: "FUYL Complete+ - Pack of 2", quantity: 3, price: "2799.00" },
        { title: "FUYL Complete+", variant_title: "Default Title", quantity: 2, price: "1499.00" },
      ],
      0,
    );
    expect(lines.map((l) => l.units)).toEqual([2, 6, 2]);
  });
});

describe("fromShopify commission base", () => {
  const order = { id: 9, created_at: "2026-12-20T10:00:00Z", line_items: [{ title: "FUYL Complete+", quantity: 1, price: "1180.00" }] };
  it("takes the GST inside the products' prices off, but not the GST on shipping", () => {
    // ₹1,180 incl. 18% GST (₹180) plus ₹100 shipping incl. ₹15.25 GST: total tax ₹195.25.
    const ev = fromShopify("orders/create", { ...order, subtotal_price: "1180.00", total_tax: "195.25", taxes_included: true, shipping_lines: [{ tax_lines: [{ price: "15.25" }] }] });
    expect(ev?.kind === "placed" && ev.netValue).toBe(1000);
  });
  it("uses the subtotal as it is when prices exclude GST", () => {
    const ev = fromShopify("orders/create", { ...order, subtotal_price: "1000.00", total_tax: "195.25", taxes_included: false });
    expect(ev?.kind === "placed" && ev.netValue).toBe(1000);
  });
});

describe("fromShopify % commission base", () => {
  it("records the products' price before discount alongside what was paid", () => {
    // ₹1,499 incl. GST, 10% code (₹149.90 off): paid ₹1,349.10, of which GST at 18% is ₹205.79.
    const ev = fromShopify("orders/create", {
      id: 11,
      created_at: "2026-12-28T10:00:00Z",
      line_items: [{ title: "FUYL COMPLETE+", quantity: 1, price: "1499.00", discount_allocations: [{ amount: "149.90" }] }],
      subtotal_price: "1349.10",
      total_tax: "205.79",
      taxes_included: true,
      discount_codes: [{ code: "FEOTSWEEKAR10" }],
    });
    expect(ev?.kind === "placed" && ev.grossValue).toBe(1499);
    expect(ev?.kind === "placed" && ev.lines?.[0]).toMatchObject({ grossValue: 1499, product: "complete" });
    expect(ev?.kind === "placed" && Math.round(ev.netValue)).toBe(1143);
  });
});

