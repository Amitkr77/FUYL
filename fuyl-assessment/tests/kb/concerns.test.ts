import { describe, expect, it } from "vitest";
import { foodsForDiet } from "@/engine/concernReport";
import { concerns, concernsFor } from "@/kb/concerns";
import { seedKnowledgeBase } from "@/kb";

const kb = seedKnowledgeBase();

describe("concern library", () => {
  it("covers every focus area with at least three concerns", () => {
    for (const a of kb.areas) expect(concernsFor(a.key).length, a.key).toBeGreaterThanOrEqual(3);
  });

  it("has unique keys, and every concern belongs to a real area", () => {
    const keys = concerns.map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
    const areas = new Set(kb.areas.map((a) => a.key));
    for (const c of concerns) expect(areas.has(c.area), c.key).toBe(true);
  });

  it("maps only to COMPLETE+ ingredients already linked (and reviewed) on that area", () => {
    for (const c of concerns) {
      const linked = new Set(kb.areas.find((a) => a.key === c.area)!.ingredients.map((i) => i.key));
      expect(c.ingredients.length, c.key).toBeGreaterThanOrEqual(2);
      for (const k of c.ingredients) expect(linked.has(k), `${c.key} → ${k}`).toBe(true);
    }
  });

  it("has content for each report section", () => {
    for (const c of concerns) {
      expect(c.foods.length, c.key).toBeGreaterThanOrEqual(2);
      expect(c.habits.length, c.key).toBeGreaterThanOrEqual(2);
      expect(c.supplements.length, c.key).toBeGreaterThanOrEqual(1);
      for (const s of c.supplements) {
        expect(["strong", "moderate", "weak"]).toContain(s.evidence);
        expect(s.note.length).toBeGreaterThan(20);
      }
    }
  });

  it("names no brands in supplement lines", () => {
    // Trademarked ingredient names (e.g. KSM-66®) belong to COMPLETE+, not to section 3.
    for (const c of concerns) for (const s of c.supplements) expect(`${s.name} ${s.note}`, c.key).not.toMatch(/[®™]/);
  });

  it("food tips respect the person's diet (no meat, eggs, dairy or roots where the diet avoids them)", () => {
    const MEAT = /\b(fish|seafood|chicken|mutton|meats?|prawns?)\b/i;
    const EGG = /\beggs?\b/i;
    const DAIRY = /\b(milk|curd|paneer|buttermilk|ghee|dairy|whey|cheese)\b/i;
    const ROOTS = /\b(onions?|garlic|beetroot|carrots?|potato(es)?|mushrooms?|radish)\b|(?<!dry )\bginger\b/i;
    const avoid: Record<string, RegExp[]> = { eggetarian: [MEAT], veg: [MEAT, EGG], jain: [MEAT, EGG, ROOTS], vegan: [MEAT, EGG, DAIRY] };
    for (const [diet, rules] of Object.entries(avoid))
      for (const c of concerns) {
        const foods = foodsForDiet(c.foods, diet);
        expect(foods.length, `${c.key} (${diet})`).toBeGreaterThanOrEqual(2);
        // "plant milk" and "soy curd" are fine on a vegan diet.
        for (const f of foods) for (const r of rules) expect(f.replace(/plant[- ]milks?|soy curd/gi, ""), `${c.key} (${diet})`).not.toMatch(r);
        // The follow-up answers' foods too.
        for (const o of c.detail?.options ?? [])
          for (const f of foodsForDiet(o.foods ?? [], diet)) for (const r of rules) expect(f.replace(/plant[- ]milks?|soy curd/gi, ""), `${c.key}/${o.value} (${diet})`).not.toMatch(r);
      }
  });

  it("every follow-up answer changes the report (adds a food, a habit or a supplement order)", () => {
    for (const c of concerns) for (const o of c.detail?.options ?? []) expect((o.foods?.length ?? 0) + (o.habits?.length ?? 0) + (o.supplements?.length ?? 0), `${c.key}/${o.value}`).toBeGreaterThan(0);
  });

  it("non-vegetarians see the tips as written", () => {
    for (const c of concerns) expect(foodsForDiet(c.foods, "nonveg")).toEqual(c.foods.map((f) => (typeof f === "string" ? f : f.text)));
  });
});
