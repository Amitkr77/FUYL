import { describe, expect, it } from "vitest";
import { buildResult, type Answers } from "@/engine";
import { isConcernReport } from "@/engine/concernReport";
import { otherMatchRequest, parseOtherMatch, wordMatch } from "@/chat/otherMatch";
import { frontierView, reportSoFar } from "@/flow/state";
import { seedKnowledgeBase } from "@/kb";
import { concernsFor } from "@/kb/concerns";
import { legacyKnowledgeBase } from "../fixtures/legacyKb";

const kb = seedKnowledgeBase();
const concerns = kb.concerns!;

const base: Answers = {
  name: { text: "Riya" },
  sex: { values: ["female"] },
  age: { number: 31 },
  country: { values: ["in"] },
  pregnancy: { values: ["no"] },
  height: { number: 160 },
  weight: { number: 58 },
};
const tail: Answers = {
  diet: { values: ["nonveg"] },
  fruit_veg: { values: ["2_3"] },
  water: { values: ["1_2"] },
  sleep_hours_g: { values: ["7_8"] },
  sleep_quality: { values: ["well"] },
  stress_level_g: { values: ["low"] },
  exercise_g: { values: ["3_4"] },
  digestion: { values: ["good"] },
  colds_g: { values: ["0_1"] },
  smoke: { values: ["no"] },
  alcohol: { values: ["never"] },
  health_gate: { values: ["no"] },
  supplements: { values: ["none"] },
  allergies: { values: ["none"] },
};

describe("food tips follow the diet", () => {
  const fitness = concernsFor("fitness").find((c) => c.key === "fit_soreness") ?? concernsFor("fitness")[0];
  const run = (diet: string) =>
    buildResult(kb, { ...base, priorities: { values: ["fitness"] }, concern_fitness: { values: [fitness.key] }, exercise: { values: ["3_4"] }, ...tail, diet: { values: [diet] } }).concerns![0].foods.join(" | ");
  it("a vegan sees no dairy or eggs; a non-vegetarian sees the tips as written", () => {
    expect(run("vegan")).not.toMatch(/\b(curd|paneer|eggs?|milk)\b/i);
    expect(run("nonveg")).toMatch(/eggs/);
  });
});

describe("supplements already taken", () => {
  it("are marked in section 3", () => {
    const energy = concernsFor("energy")[0];
    const r = buildResult(kb, { ...base, priorities: { values: ["energy"] }, concern_energy: { values: [energy.key] }, ...tail, supplements: { values: ["b12", "iron"] } });
    const sups = r.concerns![0].supplements;
    expect(sups.filter((s) => s.taking).map((s) => s.name).sort()).toEqual(["Iron", "Vitamin B12"]);
    expect(sups.find((s) => s.name === "Ashwagandha")?.taking).toBeUndefined();
  });
});

describe('"Something else"', () => {
  it("asks the AI to pick only from the concern list, and keeps only real keys", () => {
    const req = otherMatchRequest(concerns, "less hair fall");
    const schema = req.schema as { properties: { concerns: { items: { enum: string[] } } } };
    expect(schema.properties.concerns.items.enum).toEqual(concerns.map((c) => c.key));
    expect(parseOtherMatch(concerns, { concerns: ["made_up", concerns[0].key, concerns[0].key, concerns[1].key, concerns[2].key] })).toEqual([concerns[0].key, concerns[1].key]);
    expect(parseOtherMatch(concerns, "nonsense")).toEqual([]);
  });

  it("falls back to a word match without AI", () => {
    const hair = wordMatch(concerns, "I want less hair fall");
    expect(hair.length).toBeGreaterThan(0);
    expect(concerns.find((c) => c.key === hair[0])!.title.toLowerCase()).toContain("hair");
    expect(wordMatch(concerns, "help me please")).toEqual([]);
    // Only the best matches: "fall" alone mustn't pull in "falls ill".
    expect(wordMatch(concerns, "less hair fall").map((k) => concerns.find((c) => c.key === k)!.title)).toEqual(["Hair fall"]);
  });

  it("matched concerns join the report, marked as from what they told us", () => {
    const hairKey = wordMatch(concerns, "hair fall")[0];
    const answers: Answers = { ...base, priorities: { values: ["sleep", "other"] }, priorities_other: { text: "hair fall" }, concern_sleep: { values: [concernsFor("sleep")[0].key] }, sleep_hours: { values: ["7_8"] }, ...tail };
    const r = buildResult(kb, answers, { otherConcerns: [hairKey] });
    expect(r.concerns!.map((c) => c.key)).toEqual([concernsFor("sleep")[0].key, hairKey]);
    expect(r.concerns![1].fromOther).toBe(true);
    expect(r.otherGoal).toEqual({ text: "hair fall", matched: true });
  });

  it("no match: the report still uses the four sections and shows what they typed", () => {
    const answers: Answers = { ...base, priorities: { values: ["other"] }, priorities_other: { text: "something unusual" }, ...tail };
    const r = buildResult(kb, answers, { otherConcerns: [] });
    expect(r.concerns).toBeUndefined();
    expect(r.otherGoal).toEqual({ text: "something unusual", matched: false });
    expect(isConcernReport(r)).toBe(true);
  });

  it("older reports are unchanged", () => {
    const r = buildResult(legacyKnowledgeBase(), { ...base, priorities: { values: ["energy"] } });
    expect(isConcernReport(r)).toBe(false);
  });
});

describe("while answering", () => {
  it("the panel shows the report filling in", () => {
    const kept: Answers = { ...base, priorities: { values: ["gut", "sleep"] }, concern_gut: { values: [concernsFor("gut")[0].key] }, gut_freq: { values: ["weekly"] } };
    const r = reportSoFar(kb, kept)!;
    expect(r.bmi).toBe(true);
    expect(r.priorities).toEqual([
      { key: "gut", name: expect.any(String), done: true },
      { key: "sleep", name: expect.any(String), done: false },
    ]);
    expect(r.score).toEqual({ done: 1, total: 6 });
    expect(r.safety).toBe(false);
    expect(reportSoFar(legacyKnowledgeBase(), kept)).toBeUndefined();
  });

  it("the priorities card knows how many questions each option adds (for the live time estimate)", () => {
    const view = frontierView(kb, base, Object.keys(base));
    expect(view.kind === "question" && view.question.key).toBe("priorities");
    if (view.kind !== "question") return;
    const adds = view.question.adds!;
    // Gut adds its concern question and how often (digestion moves out of the health score, so net +1); energy adds one concern question.
    expect(adds.energy).toBe(1);
    expect(adds.gut).toBeGreaterThanOrEqual(1);
    expect(adds.other).toBe(1);
    expect(view.report).toBeDefined();
    expect(view.profile).toBeUndefined();
  });
});
