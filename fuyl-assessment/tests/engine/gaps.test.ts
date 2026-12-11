import { describe, expect, it } from "vitest";
import { buildResult, type Answers } from "@/engine";
import { withoutGaps } from "@/engine/findings";
import { legacyKnowledgeBase as seedKnowledgeBase } from "../fixtures/legacyKb";

const kb = seedKnowledgeBase();

const base = (over: Answers = {}): Answers => ({
  name: { text: "Priya" },
  age: { number: 29 },
  sex: { values: ["female"] },
  country: { values: ["in"] },
  diet: { values: ["vegan"] },
  priorities: { values: ["energy", "nutrients"] },
  sun: { values: ["rarely"] },
  periods: { values: ["heavy"] },
  diet_week: { grid: { grains: "d2", protein: "w3", veg: "d1", fruits: "w1" } },
  ...over,
});

const without = (a: Answers, ...keys: string[]): Answers => Object.fromEntries(Object.entries(a).filter(([k]) => !keys.includes(k)));

describe("gap report", () => {
  it("ranks the top gaps with reasons from the answers and the fill from one serve", () => {
    const g = buildResult(kb, base()).gaps!;
    expect(g).toBeDefined();
    expect(g.primary).toBe("india");
    expect(g.items.length).toBeGreaterThan(0);
    expect(g.items.length).toBeLessThanOrEqual(7);
    // Top 5 ranked by what meals give, lowest first; anything after is still well short after a serve.
    const diet = g.items.slice(0, 5).map((i) => i.dietPct);
    expect([...diet].sort((a, b) => a - b)).toEqual(diet);
    for (const extra of g.items.slice(5)) expect(extra.totalPct).toBeLessThan(55);
    for (const i of g.items) {
      expect(i.dietPct).toBeLessThan(100);
      expect(i.totalPct).toBe(i.dietPct + i.servePct);
      expect(i.filled).toBe(i.totalPct >= 90);
      expect(i.reasons.length).toBeGreaterThan(0);
      if (!i.filled) expect(i.tip).toBeTruthy();
    }
    const b12 = g.items.find((i) => i.key === "vitamin-b12")!;
    expect(b12.dietPct).toBe(0);
    expect(b12.servePct).toBe(100);
    expect(b12.filled).toBe(true);
    expect(b12.reasons[0]).toMatch(/vegan/);
    const d = g.items.find((i) => i.key === "vitamin-d3")!;
    expect(d.reasons[0]).toMatch(/hardly any sun/);
  });

  it("calls out iron as only partly filled, with heavy periods as the reason and a food tip", () => {
    const iron = buildResult(kb, base({ diet_week: { grid: { grains: "w1", protein: "w1", veg: "w1", fruits: "w1" } } })).gaps!.items.find((i) => i.key === "iron")!;
    expect(iron).toBeDefined();
    expect(iron.filled).toBe(false);
    expect(iron.reasons[0]).toBe("Heavy periods raise your iron needs");
    expect(iron.tip).toMatch(/haemoglobin/);
  });

  it("lists calcium and protein as not covered, with diet-aware tips", () => {
    const vegan = buildResult(kb, base({ diet_week: { grid: { grains: "d1", protein: "w1", veg: "d1", fruits: "d1" } } })).gaps!.notCovered;
    expect(vegan.map((n) => n.key)).toEqual(["calcium", "protein"]);
    expect(vegan[0].tip).toMatch(/plant milk/);
    expect(vegan[1].low).toBe(true);
    const nonveg = buildResult(kb, base({ diet: { values: ["nonveg"] } })).gaps!.notCovered;
    expect(nonveg[0].tip).toMatch(/milk, curd/);
    expect(nonveg[1].tip).toMatch(/eggs, chicken/);
    expect(nonveg[1].low).toBeUndefined();
  });

  it("only uses reasons the person gave", () => {
    const g = buildResult(kb, without(base({ diet: { values: ["nonveg"] } }), "sun", "periods")).gaps!;
    const all = g.items.flatMap((i) => i.reasons).join(" ");
    expect(all).not.toMatch(/sun —|periods|vegan|vegetarian/);
  });

  it("is absent without the food grid", () => {
    expect(buildResult(kb, without(base(), "diet_week")).gaps).toBeUndefined();
  });
});

describe("hiding the gaps section (settings.showGaps = false)", () => {
  it("builds new reports without gaps and with the focus-area takeaway", () => {
    const off = { ...kb, settings: { ...kb.settings, showGaps: false } };
    const r = buildResult(off, base());
    expect(r.gaps).toBeUndefined();
    expect(r.findings?.headline).not.toMatch(/low in/);
  });

  it("strips gaps from a stored report and rebuilds the takeaway without them", () => {
    const stored = buildResult(kb, base());
    expect(stored.gaps).toBeDefined();
    const hidden = withoutGaps(stored);
    expect(hidden.gaps).toBeUndefined();
    expect(hidden.findings?.headline).toBe(buildResult({ ...kb, settings: { ...kb.settings, showGaps: false } }, base()).findings?.headline);
    expect(hidden.findings?.points.some((p) => /gaps from your meals/i.test(p.text))).toBe(false);
  });
});
