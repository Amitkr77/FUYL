import { describe, expect, it } from "vitest";
import { productsFrom, sharedTermsSchema } from "./plan-input";

const form = (fields: Record<string, string | string[]>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) for (const x of [v].flat()) f.append(k, x);
  return f;
};
const complete = { p_complete_feeType: "percent", p_complete_own: "12", p_complete_fuylLead: "8", p_complete_repeatKind: "same", p_complete_months: "0" };

describe("productsFrom", () => {
  it("reads a product block", () => {
    expect(productsFrom(form({ products: "complete", ...complete }))).toEqual([{ product: "complete", feeType: "percent", own: 12, fuylLead: 8, repeat: { kind: "same" }, codeRequired: false }]);
  });
  it("refuses an empty rate instead of saving 0", () => {
    expect(productsFrom(form({ products: "complete", ...complete, p_complete_own: "" }))).toMatch(/Enter the rate for your own clients/);
  });
  it("refuses negative and too-high rates", () => {
    expect(productsFrom(form({ products: "complete", ...complete, p_complete_own: "-1" }))).toMatch(/negative/);
    expect(productsFrom(form({ products: "complete", ...complete, p_complete_own: "60" }))).toMatch(/at most 50%/);
  });
  it("ignores a product sent twice and unknown products", () => {
    const r = productsFrom(form({ products: ["complete", "complete", "nope"], ...complete }));
    expect(Array.isArray(r) && r.length).toBe(1);
  });
});

describe("sharedTermsSchema", () => {
  it("refuses empty and out-of-range values", () => {
    expect(sharedTermsSchema.safeParse({ customerDiscountPercent: "", holdDays: "7", minPayout: "500" }).success).toBe(false);
    expect(sharedTermsSchema.safeParse({ customerDiscountPercent: "10", holdDays: "9", minPayout: "500" }).success).toBe(false);
    expect(sharedTermsSchema.safeParse({ customerDiscountPercent: "10", holdDays: "7", minPayout: "500" }).data).toEqual({ customerDiscountPercent: 10, holdDays: 7, minPayout: 500 });
  });
});
