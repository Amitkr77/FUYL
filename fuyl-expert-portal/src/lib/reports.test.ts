import { describe, expect, it } from "vitest";
import { byProfession, flagsFor, recommendations, type ScoreRow } from "./reports";

const row = (over: Partial<ScoreRow>): ScoreRow => ({
  id: "e", name: "E", profession: "dietitian", status: "active", consultationsOptIn: true, assigned: 10, confirmed: 10, completed: 8, noShow: 2,
  recommended: 8, converted: 3, orders: 5, revenue: 10000, commission: 1000, avgConfirmHours: 2, openSlotsNext7: 10, agreementCurrent: true, contentApproved: 1, ...over,
});

describe("flagsFor", () => {
  it("is quiet for a healthy expert", () => expect(flagsFor(row({}))).toEqual([]));
  it("flags low show rate, conversion, no slots and an old agreement", () => {
    const texts = flagsFor(row({ completed: 6, noShow: 6, converted: 0, openSlotsNext7: 0, agreementCurrent: false })).map((f) => f.text);
    expect(texts).toEqual(["Hasn't accepted the latest agreement", "No open consultation slots in the next 7 days", "Show rate 50%", "Converts 0% of completed calls"]);
  });
});

describe("byProfession", () => {
  it("counts active experts as those with orders", () => {
    const [d] = byProfession([row({}), row({ id: "f", orders: 0, revenue: 0 })]);
    expect(d).toMatchObject({ profession: "dietitian", experts: 2, activeExperts: 1, revenue: 10000 });
  });
});

describe("recommendations", () => {
  it("spots routing, evening, language and follow-up patterns", () => {
    const out = recommendations([row({ name: "A", converted: 6 }), row({ name: "B", converted: 1 })], {
      requests: [18, 19, 19, 20, 11].map((hour, i) => ({ hour, language: i < 3 ? "Tamil" : "Hindi" })),
      supplyHours: [10, 11, 12, 13, 18],
      expertLanguages: ["English", "Hindi"],
      followUps: [
        { delayHours: 1, converted: true }, { delayHours: 1, converted: true }, { delayHours: 1, converted: false },
        { delayHours: 20, converted: false }, { delayHours: 20, converted: false }, { delayHours: 20, converted: true },
      ],
    });
    expect(out[0]).toMatch(/^Lead routing: A \(75%\)/);
    expect(out.some((s) => s.startsWith("Evening gap: 80%"))).toBe(true);
    expect(out.some((s) => s.includes("3 visitors asked for Tamil"))).toBe(true);
    expect(out.some((s) => s.includes("convert at 67%, against 33%"))).toBe(true);
  });
});
