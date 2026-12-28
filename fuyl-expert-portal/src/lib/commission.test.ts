import { describe, expect, it } from "vitest";
import type { CommissionPlan } from "./domain/types";
import { commissionFor, commissionStatus, netAfterTds, orderCommission, planProducts } from "./commission";

const plan: CommissionPlan = {
  id: "p",
  version: 1,
  categories: ["dietitian"],
  name: "Nutritionist Standard",
  feeType: "percent",
  flatFee: 0,
  ownPercent: 10,
  fuylLeadPercent: 8,
  repeat: { kind: "same" },
  customerDiscountPercent: 10,
  holdDays: 7,
  minPayout: 500,
};

describe("commissionFor", () => {
  it("pays the own-client rate on code and link orders", () => {
    expect(commissionFor(plan, { source: "code", isRepeat: false, netValue: 1349 })).toBe(135);
    expect(commissionFor(plan, { source: "link", isRepeat: false, netValue: 1349 })).toBe(135);
  });

  it("pays FUYL leads the same customer rate, even on an older plan that had a separate lead rate", () => {
    expect(commissionFor(plan, { source: "fuyl_lead", isRepeat: false, netValue: 1349 })).toBe(135);
  });

  it("pays only the flat fee on flat plans", () => {
    const p = { ...plan, feeType: "flat" as const, flatFee: 75 };
    expect(commissionFor(p, { source: "code", isRepeat: false, netValue: 1000 })).toBe(75);
  });

  it("pays % plans on the price before the customer's discount", () => {
    // ₹1,499 pack, 10% code: the customer pays ₹1,349, commission is 10% of ₹1,499.
    expect(commissionFor(plan, { source: "code", isRepeat: false, netValue: 1143, grossValue: 1499 })).toBe(150);
    const r = orderCommission(plan, { source: "code", isRepeat: false, netValue: 1143, lines: [{ product: "complete", title: "FUYL Complete+", units: 1, netValue: 1143, grossValue: 1499 }] });
    expect(r.lines[0]).toMatchObject({ grossValue: 1499, commission: 150 });
  });

  it("keeps flat fees per unit, whatever the price", () => {
    const p = { ...plan, feeType: "flat" as const, flatFee: 100 };
    expect(commissionFor(p, { source: "code", isRepeat: false, netValue: 0, grossValue: 1499, units: 2 })).toBe(200);
  });

  it("applies a reduced repeat rate", () => {
    const p = { ...plan, repeat: { kind: "reduced" as const, percent: 5 } };
    expect(commissionFor(p, { source: "code", isRepeat: true, netValue: 1000 })).toBe(50);
  });
});

describe("commissionStatus", () => {
  const delivered = "2026-12-01T10:00:00.000Z";
  it("is pending until 7 days after delivery, then approved", () => {
    expect(commissionStatus(plan, { state: "placed" }, new Date("2026-12-20"))).toBe("pending");
    expect(commissionStatus(plan, { state: "delivered", deliveredAt: delivered }, new Date("2026-12-05"))).toBe("pending");
    expect(commissionStatus(plan, { state: "delivered", deliveredAt: delivered }, new Date("2026-12-09"))).toBe("approved");
  });

  it("is reversed on return and paid once in a payout", () => {
    expect(commissionStatus(plan, { state: "returned", deliveredAt: delivered }, new Date())).toBe("reversed");
    expect(commissionStatus(plan, { state: "delivered", deliveredAt: delivered, paidOutIn: "po1" }, new Date())).toBe("paid");
  });
});

describe("netAfterTds", () => {
  it("matches the design's next payout", () => {
    expect(netAfterTds(5940)).toEqual({ gross: 5940, tds: 119, net: 5821 });
  });
});

describe("product-wise commission", () => {
  const products: CommissionPlan["products"] = [
    { product: "complete", feeType: "percent", own: 10, fuylLead: 8, repeat: { kind: "none_after", months: 6 }, codeRequired: false },
    { product: "shaker", feeType: "flat", own: 20, fuylLead: 15, repeat: { kind: "first_only" }, codeRequired: true },
  ];
  const p = { ...plan, products };
  const lines = [
    { product: "complete" as const, title: "FUYL Complete+", units: 1, netValue: 1000 },
    { product: "shaker" as const, title: "FUYL Shaker Bottle", units: 2, netValue: 300 },
    { product: undefined, title: "Gift card", units: 1, netValue: 500 },
  ];

  it("pays each product on its own block, and nothing on other products", () => {
    const r = orderCommission(p, { source: "code", isRepeat: false, netValue: 1800, lines });
    expect(r.lines.map((l) => l.commission)).toEqual([100, 40, 0]);
    expect(r.total).toBe(140);
  });

  it("pays consultation leads the same rate, and doesn't need the code there", () => {
    expect(orderCommission(p, { source: "fuyl_lead", isRepeat: false, netValue: 1800, lines }).total).toBe(100 + 40);
  });

  it("pays nothing on a code-required product when the code wasn't used", () => {
    const r = orderCommission(p, { source: "link", isRepeat: false, netValue: 1800, lines });
    expect(r.lines.map((l) => l.commission)).toEqual([100, 0, 0]);
  });

  it("applies one-time and for-N-months repeat rules", () => {
    const first = new Date("2026-01-10T00:00:00Z");
    const inside = orderCommission(p, { source: "code", isRepeat: true, netValue: 1800, lines, placedAt: "2026-05-01T00:00:00Z" }, first);
    expect(inside.lines.map((l) => l.commission)).toEqual([100, 0, 0]);
    const after = orderCommission(p, { source: "code", isRepeat: true, netValue: 1800, lines, placedAt: "2026-07-11T00:00:00Z" }, first);
    expect(after.total).toBe(0);
  });

  it("reads older plans as one FUYL Complete+ block", () => {
    expect(planProducts(plan)).toEqual([{ product: "complete", feeType: "percent", own: 10, fuylLead: 10, repeat: { kind: "same" }, codeRequired: false }]);
    expect(orderCommission(plan, { source: "code", isRepeat: false, netValue: 1000, product: "FUYL Shaker Bottle" }).total).toBe(0);
  });
});
