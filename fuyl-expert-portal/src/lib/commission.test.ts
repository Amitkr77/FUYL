import { describe, expect, it } from "vitest";
import type { CommissionPlan } from "./domain/types";
import { commissionFor, commissionStatus, netAfterTds } from "./commission";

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

  it("pays the lower rate on FUYL leads", () => {
    expect(commissionFor(plan, { source: "fuyl_lead", isRepeat: false, netValue: 1349 })).toBe(108);
  });

  it("adds a flat fee for flat + % plans", () => {
    const p = { ...plan, feeType: "flat_plus_percent" as const, flatFee: 50 };
    expect(commissionFor(p, { source: "code", isRepeat: false, netValue: 1000 })).toBe(150);
  });

  it("pays only the flat fee on flat plans", () => {
    const p = { ...plan, feeType: "flat" as const, flatFee: 75 };
    expect(commissionFor(p, { source: "code", isRepeat: false, netValue: 1000 })).toBe(75);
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
