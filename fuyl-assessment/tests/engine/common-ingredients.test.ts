import { describe, expect, it } from "vitest";
import { buildResult, type Answers } from "@/engine";
import { seedKnowledgeBase } from "@/kb";

/**
 * "Common to your focus areas": ingredients linked in the knowledge base to
 * two or more of the person's chosen areas, whichever card lists them.
 */
const kb = seedKnowledgeBase();
const person = (priorities: string[]): Answers => ({
  name: { text: "Test" },
  sex: { values: ["female"] },
  age: { number: 30 },
  priorities: { values: priorities },
});

describe("common ingredients", () => {
  it("lists ingredients shared by two or more focus areas, with those areas", () => {
    const r = buildResult(kb, person(["sleep", "stress"]));
    const common = r.commonIngredients ?? [];
    expect(common.length).toBeGreaterThan(0);
    const chosen = new Set(r.areas.map((a) => a.name));
    for (const c of common) {
      expect(c.areas.length).toBeGreaterThanOrEqual(2);
      for (const name of c.areas) expect(chosen.has(name)).toBe(true);
      // Every listed area really links this ingredient in the KB.
      for (const name of c.areas) {
        const area = kb.areas.find((a) => a.name === name)!;
        expect(area.ingredients.some((ai) => ai.key === c.key)).toBe(true);
      }
    }
    expect(common.length).toBeLessThanOrEqual(6);
  });

  it("is absent with a single focus area", () => {
    expect(buildResult(kb, person(["fitness"])).commonIngredients).toBeUndefined();
  });
});
