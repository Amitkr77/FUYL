import { describe, expect, it } from "vitest";
import { bmiAdvice, buildResult, type Answers, type AssessmentResult, type ResultConcern } from "@/engine";
import { concernGroups, concernHeadline, topSupplements } from "@/engine/concernReport";
import { seedKnowledgeBase } from "@/kb";

/** Summary report: one block per priority area, short supplement lists, a catchy headline and BMI advice. */
const rc = (over: Partial<ResultConcern>): ResultConcern => ({
  key: "k",
  area: "gut",
  areaName: "Gut health",
  title: "T",
  label: "L",
  foods: [],
  habits: [],
  supplements: [],
  ingredients: [],
  ...over,
});

describe("concernGroups", () => {
  const a = rc({ key: "a", title: "Bloating", foods: ["Curd daily", "Ginger tea", "Cooked veg", "Fourth food"], habits: ["Walk after meals", "Eat slowly"], doctorNote: "See a doctor if X", supplements: [
    { name: "Probiotics", evidence: "moderate", note: "n" },
    { name: "Peppermint", evidence: "moderate", note: "n" },
    { name: "Enzymes", evidence: "weak", note: "n" },
  ] });
  const b = rc({ key: "b", title: "Acidity", foods: ["Curd daily!", "Small meals"], habits: ["Walk after meals", "Early dinner"], supplements: [{ name: "Probiotics", evidence: "moderate", note: "n" }] });
  const s = rc({ key: "s", area: "sleep", areaName: "Sleep", title: "Falling asleep", foods: ["Light dinner"], habits: ["No screens"] });

  it("makes one block per area, in order", () => {
    const g = concernGroups([a, s, b]);
    expect(g.map((x) => x.area)).toEqual(["gut", "sleep"]);
    expect(g[0].concerns.map((c) => c.key)).toEqual(["a", "b"]);
  });

  it("lists shared tips once and first, and labels the rest with their concern", () => {
    const [gut] = concernGroups([a, b]);
    expect(gut.foods[0]).toEqual({ text: "Curd daily" });
    expect(gut.habits[0]).toEqual({ text: "Walk after meals" });
    expect(gut.foods.find((f) => f.text === "Small meals")!.for).toEqual(["Acidity"]);
    // At most 3 tips from each concern.
    expect(gut.foods.some((f) => f.text === "Fourth food")).toBe(false);
  });

  it("a single-concern block has no labels", () => {
    const [gut] = concernGroups([a]);
    expect(gut.foods.every((f) => !f.for)).toBe(true);
    expect(gut.supplements.every((sp) => !("for" in sp))).toBe(true);
  });

  it("merges supplements across concerns and keeps one or two per concern", () => {
    const [gut] = concernGroups([a, b]);
    expect(gut.supplements.map((sp) => sp.name)).toEqual(["Probiotics", "Peppermint"]);
    expect(gut.supplements[0].for).toBeUndefined();
    expect(gut.supplements[1].for).toEqual(["Bloating"]);
    expect(gut.doctorNotes).toEqual(["See a doctor if X"]);
  });
});

describe("topSupplements", () => {
  it("keeps two, plus a third only when it has strong evidence", () => {
    const l = (e: ("strong" | "moderate" | "weak")[]) => e.map((evidence, i) => ({ name: `s${i}`, evidence, note: "" }));
    expect(topSupplements(l(["strong", "moderate", "weak", "weak"])).length).toBe(2);
    expect(topSupplements(l(["strong", "moderate", "strong", "strong"])).length).toBe(3);
  });
});

describe("concernHeadline", () => {
  const w = (score: number) => ({ score, label: "", pillars: [1, 2, 3, 4].map((i) => ({ key: `p${i}`, name: "", score, evidence: [] })) });
  const r = (over: Partial<AssessmentResult>) => ({ name: "Riya", concerns: [rc({ title: "Bloating and gas" })], ...over }) as AssessmentResult;

  it("is short, uses the score, and doesn't list the concerns", () => {
    const h = concernHeadline(r({ wellness: w(72) }));
    expect(h).toBe("Riya, a few smart swaps could take you from 72 to 80+.");
    expect(h).not.toContain("Bloating");
    expect(concernHeadline(r({ wellness: w(90) }))).toMatch(/great shape/);
    expect(concernHeadline(r({ wellness: w(40) }))).toMatch(/easy wins/);
  });

  it("works without a name or score", () => {
    expect(concernHeadline(r({ name: undefined }))).toMatch(/^Your plan is ready/);
  });
});

describe("BMI advice", () => {
  it("fits the BMI band and the protein and exercise answers", () => {
    expect(bmiAdvice("overweight")[0]).toMatch(/calorie deficit/);
    expect(bmiAdvice("healthy")[0]).toMatch(/maintenance/);
    expect(bmiAdvice("underweight")[0]).toMatch(/surplus/);
    expect(bmiAdvice("obese")[0]).toMatch(/doctor or dietitian/);
    expect(bmiAdvice("healthy", { protein: "rarely", exercise: "0" }).length).toBe(3);
    expect(bmiAdvice("healthy", { protein: "every", exercise: "5p" }).length).toBe(1);
  });

  it("is saved with the report", () => {
    const kb = seedKnowledgeBase();
    const answers: Answers = { height: { number: 165 }, weight: { number: 80 }, protein_meals: { values: ["one"] }, exercise: { values: ["3_4"] } };
    const body = buildResult(kb, answers).body!;
    expect(body.category).toBe("obese");
    expect(body.advice).toEqual(bmiAdvice("obese", { protein: "one", exercise: "3_4" }));
  });
});
