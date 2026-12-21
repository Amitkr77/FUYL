import { describe, expect, it } from "vitest";
import { attribute, type AttributionContext } from "./attribution";
import { frozenCommission } from "./commission";
import type { CommissionPlan } from "./domain/types";
import { financialYear, tdsFor } from "./tds";
import { orderedParams, render, variablesOf } from "./templates";

const day = (d: number) => new Date(Date.UTC(2026, 11, d, 6));
const ctx = (over: Partial<AttributionContext> = {}): AttributionContext => ({
  expertByCode: (c) => ({ ANANYA10: "exp-a", KABIR10: "exp-k" })[c],
  expertByRef: (r) => ({ ananya: "exp-a", kabir: "exp-k" })[r],
  isSelf: (id, h) => id === "exp-a" && h.includes("h-ananya"),
  leads: [],
  priorOrders: [],
  attributionDays: 30,
  ...over,
});

describe("attribute", () => {
  it("credits the code over a link", () => {
    const a = attribute({ code: "kabir10", ref: "ananya", customerHashes: ["h1"], placedAt: day(10) }, ctx());
    expect(a).toMatchObject({ expertId: "exp-k", source: "code", rule: "code", isRepeat: false });
  });
  it("credits the link when no code is used", () => {
    expect(attribute({ ref: "Ananya", customerHashes: ["h1"], placedAt: day(10) }, ctx())).toMatchObject({ expertId: "exp-a", source: "link" });
  });
  it("credits a consultation lead within 30 days as FUYL-sourced", () => {
    const leads = [{ id: "req1", expertId: "exp-k", at: day(1), hashes: ["h1"] }];
    const a = attribute({ customerHashes: ["h1"], placedAt: day(20) }, ctx({ leads }));
    expect(a).toMatchObject({ expertId: "exp-k", source: "fuyl_lead", rule: "consultation_lead", leadId: "req1" });
  });
  it("ignores leads outside the window or for someone else", () => {
    const leads = [
      { id: "old", expertId: "exp-k", at: new Date(Date.UTC(2026, 9, 1)), hashes: ["h1"] },
      { id: "other", expertId: "exp-k", at: day(1), hashes: ["h2"] },
    ];
    expect(attribute({ customerHashes: ["h1"], placedAt: day(20) }, ctx({ leads })).rule).toBe("none");
  });
  it("credits repeat orders to the first expert", () => {
    const priorOrders = [{ expertId: "exp-a", source: "code" as const, placedAt: day(2) }];
    const a = attribute({ customerHashes: ["h1"], placedAt: day(20) }, ctx({ priorOrders }));
    expect(a).toMatchObject({ expertId: "exp-a", rule: "repeat", isRepeat: true, firstOrderAt: day(2) });
  });
  it("marks a code order from a returning customer as repeat", () => {
    const priorOrders = [{ expertId: "exp-a", source: "link" as const, placedAt: day(2) }];
    expect(attribute({ code: "ANANYA10", customerHashes: ["h1"], placedAt: day(20) }, ctx({ priorOrders })).isRepeat).toBe(true);
  });
  it("blocks an expert's own order", () => {
    expect(attribute({ code: "ANANYA10", customerHashes: ["h-ananya"], placedAt: day(5) }, ctx())).toMatchObject({ rule: "self_order_blocked" });
    expect(attribute({ code: "ANANYA10", customerHashes: ["h-ananya"], placedAt: day(5) }, ctx()).expertId).toBeUndefined();
  });
  it("leaves orders with no match unattributed", () => {
    expect(attribute({ code: "SALE20", customerHashes: ["h9"], placedAt: day(5) }, ctx()).rule).toBe("none");
  });
});

const plan: CommissionPlan = {
  id: "p", version: 1, name: "P", categories: [], feeType: "percent", flatFee: 0, ownPercent: 10, fuylLeadPercent: 8,
  repeat: { kind: "none_after", months: 6 }, customerDiscountPercent: 10, holdDays: 7, minPayout: 500,
};

describe("frozenCommission", () => {
  it("pays repeats inside the window and nothing after it", () => {
    const first = new Date("2026-01-10T00:00:00Z");
    expect(frozenCommission(plan, { source: "code", isRepeat: true, netValue: 1000, placedAt: "2026-05-01T00:00:00Z" }, first)).toBe(100);
    expect(frozenCommission(plan, { source: "code", isRepeat: true, netValue: 1000, placedAt: "2026-07-11T00:00:00Z" }, first)).toBe(0);
  });
});

describe("tds", () => {
  it("knows the financial year in IST", () => {
    expect(financialYear(new Date("2026-03-31T18:30:00Z"))).toBe("2026-27"); // 1 April, 00:00 IST
    expect(financialYear(new Date("2026-03-31T18:29:00Z"))).toBe("2025-26"); // 31 March, 23:59 IST
    expect(financialYear(new Date("2027-01-15T00:00:00Z"))).toBe("2026-27");
  });
  it("deducts nothing under the threshold", () => {
    expect(tdsFor({ gross: 5000, fyGrossBefore: 10000, fyTdsBefore: 0, percent: 2, threshold: 20000 })).toEqual({ gross: 5000, tds: 0, net: 5000 });
  });
  it("catches up on the whole year once the threshold is passed", () => {
    expect(tdsFor({ gross: 6000, fyGrossBefore: 18000, fyTdsBefore: 0, percent: 2, threshold: 20000 })).toEqual({ gross: 6000, tds: 480, net: 5520 });
    expect(tdsFor({ gross: 5000, fyGrossBefore: 24000, fyTdsBefore: 480, percent: 2, threshold: 20000 })).toEqual({ gross: 5000, tds: 100, net: 4900 });
  });
});

describe("templates", () => {
  it("fills variables and lists them in order", () => {
    expect(render("Hi {{name}}, {{ code }} {{missing}}!", { name: "Asha", code: "X10" })).toBe("Hi Asha, X10 !");
    expect(variablesOf("{{a}} {{b}} {{a}}")).toEqual(["a", "b"]);
    expect(orderedParams(["b", "a"], { a: "1", b: "" })).toEqual(["-", "1"]);
    expect(orderedParams(["a"], { a: "Line one\nLine two\t  end" })).toEqual(["Line one Line two end"]);
  });
});
