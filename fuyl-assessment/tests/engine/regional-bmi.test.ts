import { describe, expect, it } from "vitest";
import { buildBody, buildResult, renderQuestionByKey, type Answers } from "@/engine";
import { convertUnits } from "@/chat/understand";
import { seedKnowledgeBase } from "@/kb";

const kb = seedKnowledgeBase();
const base: Answers = { name: { text: "Asha" }, sex: { values: ["female"] }, age: { number: 30 }, diet: { values: ["veg"] } };
const label = (answers: Answers, row: string) => renderQuestionByKey(kb, answers, "diet_week")!.rows!.find((r) => r.key === row)!.label;

describe("food questions", () => {
  it("uses India-wide wording (no location question); eggetarians see just \"Eggs\"", () => {
    expect(kb.questions.some((q) => q.key === "country" || q.key === "state")).toBe(false);
    expect(label(base, "grains")).toBe("Rice, roti or millets");
    expect(label({ ...base, diet: { values: ["eggetarian"] } }, "animal")).toBe("Eggs");
    expect(label({ ...base, diet: { values: ["nonveg"] } }, "animal")).toBe("Eggs, chicken, fish or mutton");
  });

  it("the food grid has two groups and at most 8 rows", () => {
    const q = renderQuestionByKey(kb, { ...base, diet: { values: ["nonveg"] } }, "diet_week")!;
    expect(q.rows!.length).toBeLessThanOrEqual(8);
    expect(q.rows!.filter((r) => r.section).map((r) => r.section)).toEqual(["Base of your plate (macros)", "Protective foods (micros)"]);
  });
});

describe("BMI", () => {
  it("uses Asian cut-offs for India and other Asian countries, WHO ones elsewhere", () => {
    const b = (h: number, w: number, country?: string, age?: number) =>
      buildBody({ height: { number: h }, weight: { number: w }, ...(country ? { country: { values: [country] } } : {}), ...(age ? { age: { number: age } } : {}) })!;
    expect(b(165, 62, "in")).toMatchObject({ bmi: 22.8, category: "healthy", standard: "asian", population: "Indian adults", healthyRange: [51, 62] });
    expect(b(165, 62)).toMatchObject({ standard: "asian", population: "Indian adults" }); // no country → India-first
    expect(b(170, 72, "in")).toMatchObject({ bmi: 24.9, category: "overweight" }); // Asian: 23–24.9
    expect(b(170, 75, "in")).toMatchObject({ bmi: 26, category: "obese" }); // Asian: 25+
    expect(b(170, 75, "bd")).toMatchObject({ category: "obese", standard: "asian", population: "Asian adults" }); // Bangladesh: Asian cut-offs too
    expect(b(170, 75, "us")).toMatchObject({ category: "overweight", standard: "who" }); // WHO: 25–29.9
    expect(b(170, 70, "gb")).toMatchObject({ bmi: 24.2, category: "healthy", standard: "who" });
    expect(b(170, 50, "in").category).toBe("underweight");
    expect(b(170, 70, "in", 70).olderAdult).toBe(true);
    expect(b(170, 70, "in", 40).olderAdult).toBeUndefined();
    expect(buildBody({ height: { number: 170 } })).toBeUndefined();
  });

  it("is in the result and the summary of findings", () => {
    const r = buildResult(kb, { ...base, country: { values: ["in"] }, pregnancy: { values: ["no"] }, priorities: { values: ["energy"] }, height: { number: 160 }, weight: { number: 58 } });
    expect(r.body).toMatchObject({ bmi: 22.7, label: "Healthy range" });
    expect(r.findings!.points.find((p) => p.kind === "body")!.text).toMatch(/Your BMI is 22\.7 — in the healthy range \(18\.5–22\.9 for Indian adults\)/);
  });

  it("understands feet, metres, pounds and decimals in typed answers", () => {
    const height = kb.questions.find((q) => q.key === "height")!;
    const weight = kb.questions.find((q) => q.key === "weight")!;
    expect(convertUnits(height, "5 ft 6")).toBe(168);
    expect(convertUnits(height, `5'4"`)).toBe(163);
    expect(convertUnits(height, "1.7 m")).toBe(170);
    expect(convertUnits(weight, "140 lbs")).toBe(64);
    expect(convertUnits(weight, "62.5 kg")).toBe(63);
    expect(convertUnits(height, "165")).toBeUndefined();
  });
});
