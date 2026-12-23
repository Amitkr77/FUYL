import { describe, expect, it } from "vitest";
import type { CommissionPlan } from "./domain/types";
import { planChanges } from "./plan-text";

const base: CommissionPlan = {
  id: "p",
  name: "Standard",
  version: 1,
  categories: ["nutritionist"],
  products: [{ product: "complete", feeType: "percent", own: 10, fuylLead: 8, repeat: { kind: "same" }, codeRequired: false }],
  feeType: "percent",
  flatFee: 0,
  ownPercent: 10,
  fuylLeadPercent: 8,
  repeat: { kind: "same" },
  customerDiscountPercent: 10,
  holdDays: 7,
  minPayout: 500,
};

describe("planChanges", () => {
  it("is empty for the same terms", () => {
    expect(planChanges(base, { ...base })).toEqual([]);
  });

  it("lists each changed field", () => {
    const plan: CommissionPlan = {
      ...base,
      products: [
        { product: "complete", feeType: "percent", own: 15, fuylLead: 8, repeat: { kind: "none_after", months: 6 }, codeRequired: true },
        { product: "shaker", feeType: "flat", own: 20, fuylLead: 15, repeat: { kind: "first_only" }, codeRequired: true },
      ],
      customerDiscountPercent: 12,
      holdDays: 15,
      minPayout: 1000,
    };
    expect(planChanges(base, plan)).toEqual([
      "FUYL Complete+ own clients: 10% → 15%",
      "FUYL Complete+ repeat orders: every order → 6 months",
      "FUYL Complete+ code required: no → yes",
      "FUYL Shaker Bottle added: ₹20 own, ₹15 FUYL leads",
      "Client discount: 10% → 12%",
      "Buffer: 7 → 15 days",
      "Minimum payout: ₹500 → ₹1,000",
    ]);
  });

  it("notes a removed product and a fee type switch", () => {
    const two: CommissionPlan = { ...base, products: [...base.products!, { product: "shaker", feeType: "flat", own: 20, fuylLead: 15, repeat: { kind: "same" }, codeRequired: false }] };
    const plan: CommissionPlan = { ...base, products: [{ product: "complete", feeType: "flat", own: 100, fuylLead: 80, repeat: { kind: "same" }, codeRequired: false }] };
    expect(planChanges(two, plan)).toEqual([
      "FUYL Complete+ fee type: % of order value → flat fee",
      "FUYL Complete+ own clients: 10% → ₹100",
      "FUYL Complete+ FUYL leads: 8% → ₹80",
      "FUYL Shaker Bottle removed",
    ]);
  });
});
