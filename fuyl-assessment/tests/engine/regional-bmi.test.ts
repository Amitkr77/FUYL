import { describe, expect, it } from "vitest";
import { buildBody, buildResult, renderQuestionByKey, type Answers } from "@/engine";
import { convertUnits } from "@/chat/understand";
import { seedKnowledgeBase } from "@/kb";
import { REGION_STATES, STATE_OPTIONS } from "@/kb/locations";

const kb = seedKnowledgeBase();
const base: Answers = { name: { text: "Asha" }, sex: { values: ["female"] }, age: { number: 30 }, diet: { values: ["veg"] } };
const label = (answers: Answers, row: string) => renderQuestionByKey(kb, answers, "diet_week")!.rows!.find((r) => r.key === row)!.label;

describe("food questions use regional wording", () => {
  it("every state belongs to exactly one region", () => {
    const all = Object.values(REGION_STATES).flat();
    expect(new Set(all).size).toBe(all.length);
    expect(STATE_OPTIONS.map((o) => o.value).sort()).toEqual([...all].sort());
  });

  it("picks the wording for the person's state, a global one outside India, and the all-India default otherwise", () => {
    const at = (country: string, state?: string): Answers => ({ ...base, country: { values: [country] }, ...(state ? { state: { values: [state] } } : {}) });
    expect(label(at("in", "tamil-nadu"), "pulses")).toBe("Sambar, rasam dal or sundal");
    expect(label(at("in", "punjab"), "pulses")).toBe("Dal, rajma or chole");
    expect(label(at("in", "west-bengal"), "rice")).toBe("Rice (bhaat), chiura or muri");
    expect(label(at("in", "gujarat"), "wheat")).toBe("Chapati, thepla or puran poli");
    expect(label(at("us"), "pulses")).toBe("Beans, lentils, chickpeas or tofu");
    expect(label(at("us"), "wheat")).toBe("Bread, pasta or other wheat foods");
    expect(label(base, "pulses")).toBe("Dal, beans, chana, rajma or soy");
  });

  it("rice- and wheat-based diets give different estimates", () => {
    const week = (rice: string, wheat: string) => ({ rice, wheat, dairy: "d1", pulses: "d1", greens: "w3", veg: "d1", fruits: "d1", nuts: "w1", millets: "never", outside: "w1", sweets: "w1" });
    const iron = (rice: string, wheat: string) =>
      buildResult(kb, { ...base, country: { values: ["in"] }, pregnancy: { values: ["no"] }, priorities: { values: ["energy"] }, diet_week: { grid: week(rice, wheat) } }).nutrients!.rows.find(
        (r) => r.key === "iron",
      )!.diet!;
    expect(iron("never", "d2")).toBeGreaterThan(iron("d2", "never"));
  });
});

describe("BMI", () => {
  it("uses Indian cut-offs for people in India and WHO ones elsewhere", () => {
    const b = (h: number, w: number, country = "in") => buildBody({ height: { number: h }, weight: { number: w } }, country === "in" ? "india" : "global")!;
    expect(b(165, 62)).toMatchObject({ bmi: 22.8, category: "healthy", standard: "asian", healthyRange: [51, 62] });
    expect(b(170, 72)).toMatchObject({ bmi: 24.9, category: "overweight" }); // Indian cut-offs: 23–24.9
    expect(b(170, 75)).toMatchObject({ bmi: 26, category: "obese" }); // 25+ for Indian adults
    expect(b(170, 75, "us").category).toBe("overweight"); // WHO: 25–29.9
    expect(b(170, 70)).toMatchObject({ bmi: 24.2, category: "overweight" });
    expect(b(170, 70, "us")).toMatchObject({ bmi: 24.2, category: "healthy", standard: "who" });
    expect(b(170, 50).category).toBe("underweight");
    expect(buildBody({ height: { number: 170 } }, "india")).toBeUndefined();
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
