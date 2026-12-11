import { describe, expect, it } from "vitest";
import { buildResult, nextStep, type Answers } from "@/engine";
import { buildHealthScore } from "@/engine/healthScore";
import { checkKnowledgeBase } from "@/engine/check";
import { seedKnowledgeBase } from "@/kb";
import { AREAS } from "@/kb/areas";
import { concernsFor } from "@/kb/concerns";
import { legacyKnowledgeBase } from "../fixtures/legacyKb";

/**
 * The concern-based assessment: fixed base → the health score → a concern
 * question per chosen priority, each picked concern with a follow-up → safety.
 * Every question feeds the report.
 */
const kb = seedKnowledgeBase();
const NEUTRAL = ["no", "none", "never", "good", "well", "low", "4p", "2_3", "7_8", "3_4", "0_1", "occasional"];

function walk(script: Record<string, string | number | string[]>): { asked: string[]; answers: Answers; done: boolean } {
  const answers: Answers = {};
  const asked: string[] = [];
  for (let i = 0; i < 80; i++) {
    const s = nextStep(kb, answers);
    if (s.kind !== "question") return { asked, answers, done: s.kind === "complete" };
    const q = s.question;
    asked.push(q.key);
    const v = script[q.key];
    if (q.type === "text") answers[q.key] = { text: String(v ?? "Sam") };
    else if (q.type === "number") answers[q.key] = { number: Number(v ?? (q.key === "height" ? 165 : q.key === "weight" ? 62 : 30)) };
    else if (q.type === "grid") answers[q.key] = { grid: Object.fromEntries((q.rows ?? []).map((r) => [r.key, "d1"])) };
    else {
      const opts = (q.options ?? []).map((o) => o.value);
      const pick = q.key.startsWith("concern_") ? opts[0] : (opts.find((o) => NEUTRAL.includes(o)) ?? opts[0]);
      answers[q.key] = { values: v === undefined ? [pick] : Array.isArray(v) ? v : [String(v)] };
    }
  }
  return { asked, answers, done: false };
}

const base = { sex: "female", age: 34, pregnancy: "no", country: "in" };
const FACTS = ["sleep_hours", "stress_level", "exercise", "colds"];

describe("concern-based assessment flow", () => {
  it("the seed validates (no errors, no warnings)", () => {
    expect(checkKnowledgeBase(kb)).toEqual([]);
  });

  it("asks the health score first, then each priority's concern and its follow-up, then safety", () => {
    const { asked, done } = walk({ ...base, priorities: ["gut", "sleep"] });
    expect(done).toBe(true);
    const at = (k: string) => asked.indexOf(k);
    // Health score straight after the basics, protein included …
    expect(at("diet")).toBeGreaterThan(at("priorities"));
    expect(at("protein_meals")).toBeGreaterThan(at("diet"));
    for (const k of ["sleep_hours", "stress_level", "exercise", "colds", "alcohol"]) expect(at(k), k).toBeLessThan(at("concern_gut"));
    // … then the priorities, each concern followed by its follow-up …
    const gutPick = concernsFor("gut")[0].key;
    expect(at(`detail_${gutPick}`)).toBeGreaterThan(at("concern_gut"));
    expect(at("gut_freq")).toBeGreaterThan(at("concern_gut"));
    expect(at("concern_sleep")).toBeGreaterThan(at("concern_gut"));
    // … and safety is last.
    expect(at("health_gate")).toBeGreaterThan(at("concern_sleep"));
    // Covered in more detail by the priorities, so not asked in the health score.
    expect(asked).not.toContain("sleep_quality");
    expect(asked).not.toContain("digestion");
    expect(asked.filter((k) => k.endsWith("_g"))).toEqual([]);
    // Nothing from areas that weren't picked.
    expect(asked.filter((k) => k.startsWith("concern_")).sort()).toEqual(["concern_gut", "concern_sleep"]);
    expect(asked.filter((k) => k.startsWith("detail_")).length).toBe(2);
  });

  it("every health-score fact is asked exactly once, whatever is picked", () => {
    const areaKeys = AREAS.map((a) => a.key);
    for (let i = 0; i < areaKeys.length; i++) {
      const picks = [areaKeys[i], areaKeys[(i + 5) % areaKeys.length]];
      const { asked, done } = walk({ ...base, priorities: picks });
      expect(done, picks.join("+")).toBe(true);
      for (const f of FACTS) {
        const n = asked.filter((k) => k === f || k === `${f}_g`).length;
        expect(n, `${f} for ${picks.join("+")}`).toBe(1);
      }
      for (const p of picks) expect(asked, p).toContain(`concern_${p}`);
    }
  });

  it("stays reasonable: one priority in under 26 questions, two in under 29", () => {
    expect(walk({ ...base, priorities: ["energy"] }).asked.length).toBeLessThan(26);
    expect(walk({ ...base, priorities: ["gut", "sleep"] }).asked.length).toBeLessThan(29);
  });

  it("allows more than 3 priorities, warns that it gets longer, and adds only a concern question (+ its follow-up) per extra area", () => {
    const pri = kb.questions.find((q) => q.key === "priorities")!;
    expect(pri.maxSelect).toBeUndefined();
    expect(pri.manyNote?.over).toBe(3);
    const two = walk({ ...base, priorities: ["energy", "focus"] }).asked.length;
    const four = walk({ ...base, priorities: ["energy", "focus", "skin", "hair"] }).asked.length;
    expect(four - two).toBeLessThanOrEqual(4);
    const all = walk({ ...base, priorities: AREAS.map((a) => a.key) });
    expect(all.done).toBe(true);
  });

  it("every priority/health-score question says which section it is for and why it is asked", () => {
    for (const q of kb.questions.filter((q) => q.block === "feel" || q.block === "lifestyle")) {
      expect(q.tag, q.key).toBeTruthy();
      expect(q.why, q.key).toBeTruthy();
    }
  });

  it("concern options come from the concern library, up to 2 picks", () => {
    for (const a of AREAS) {
      const q = kb.questions.find((x) => x.key === `concern_${a.key}`)!;
      expect(q, a.key).toBeDefined();
      expect(q.maxSelect).toBe(2);
      expect(q.options!.map((o) => o.value)).toEqual(concernsFor(a.key).map((c) => c.key));
    }
  });
});

describe("health score", () => {
  const SCORED = ["protein_meals", "fruit_veg", "water", "sleep_hours", "sleep_quality", "stress_level", "exercise", "digestion", "gut_freq", "colds"];

  it("has a score for every option of every scored question", () => {
    for (const key of SCORED) {
      const q = kb.questions.find((x) => x.key === key || x.key === `${key}_g`)!;
      expect(q, key).toBeDefined();
      for (const o of q.options!) {
        const w = buildHealthScore({ [q.key]: { values: [o.value] } });
        expect(w, `${key}=${o.value}`).toBeDefined();
        expect(w!.pillars.length, `${key}=${o.value}`).toBe(1);
      }
    }
  });

  it("scores all six pillars for a full assessment", () => {
    const { answers } = walk({ ...base, priorities: ["gut", "sleep"] });
    const w = buildResult(kb, answers).wellness!;
    expect(w.pillars.map((p) => p.key).sort()).toEqual(["activity", "digestion", "immunity", "mind", "nutrition", "sleep"]);
    expect(w.notAssessed).toBeUndefined();
  });

  it("is the weighted average of the pillars, minus smoking and alcohol", () => {
    const good: Answers = {
      fruit_veg: { values: ["4p"] },
      water: { values: ["2_3"] },
      sleep_hours_g: { values: ["7_8"] },
      sleep_quality: { values: ["well"] },
      stress_level_g: { values: ["low"] },
      exercise_g: { values: ["5p"] },
      digestion: { values: ["good"] },
      colds_g: { values: ["0_1"] },
    };
    const w = buildHealthScore(good)!;
    // Nutrition avg(95, 90) = 93; the other five pillars 95 → 94.7.
    expect(w.score).toBe(95);
    expect(w.label).toBe("Excellent");
    expect(buildHealthScore({ ...good, smoke: { values: ["yes"] }, alcohol: { values: ["most"] } })!.score).toBe(79);
    const poor = buildHealthScore({ ...good, sleep_hours_g: { values: ["lt5"] }, stress_level_g: { values: ["very"] }, exercise_g: { values: ["0"] } })!;
    expect(poor.score).toBeLessThan(70);
  });

  it("counts protein in the nutrition pillar", () => {
    const n = (v: string) => buildHealthScore({ fruit_veg: { values: ["4p"] }, protein_meals: { values: [v] } })!.pillars.find((p) => p.key === "nutrition")!.score;
    expect(n("every")).toBeGreaterThan(n("rarely"));
  });

  it("people who chose sleep get a sleep-quality score from their concerns", () => {
    const w = buildHealthScore({ sleep_hours: { values: ["7_8"] }, concern_sleep: { values: ["a", "b"] } })!;
    expect(w.pillars.find((p) => p.key === "sleep")!.score).toBe(65);
  });
});

describe("concern follow-ups (Q3)", () => {
  it("every concern has a follow-up, and its supplements are in the concern's own list", () => {
    for (const c of kb.concerns!) {
      expect(c.detail, c.key).toBeDefined();
      const names = new Set(c.supplements.map((sp) => sp.name));
      for (const o of c.detail!.options) for (const n of o.supplements ?? []) expect(names.has(n), `${c.key}/${o.value}: ${n}`).toBe(true);
      expect(kb.questions.find((q) => q.key === `detail_${c.key}`), c.key).toBeDefined();
    }
  });

  it("the answer puts its own tips and supplements first in the report", () => {
    const c = kb.concerns!.find((x) => x.key === "gut_bloat")!;
    const opt = c.detail!.options.find((o) => o.value === "evening")!;
    const { answers } = walk({ ...base, priorities: ["gut"], concern_gut: ["gut_bloat"], detail_gut_bloat: "evening" });
    const r = buildResult(kb, answers).concerns!.find((x) => x.key === "gut_bloat")!;
    expect(r.detail).toBe(opt.summary);
    expect(r.foods[0]).toBe(opt.foods![0]);
    expect(r.supplements[0].name).toBe(opt.supplements![0]);
  });
});

describe("concerns in the report", () => {
  it("lists the picked concerns in priority order, with foods, habits, supplements and COMPLETE+ ingredients", () => {
    const gut = concernsFor("gut")[0];
    const sleep = concernsFor("sleep").slice(0, 2);
    const { answers } = walk({ ...base, priorities: ["sleep", "gut"], concern_sleep: sleep.map((c) => c.key), concern_gut: [gut.key] });
    const r = buildResult(kb, answers);
    expect(r.concerns!.map((c) => c.key)).toEqual(expect.arrayContaining([...sleep.map((c) => c.key), gut.key]));
    expect(r.concerns!.length).toBe(3);
    for (const c of r.concerns!) {
      expect(c.foods.length).toBeGreaterThan(0);
      expect(c.habits.length).toBeGreaterThan(0);
      expect(c.supplements.length).toBeGreaterThan(0);
      expect(c.ingredients.length).toBeGreaterThan(0);
      const linked = new Set(kb.areas.find((a) => a.key === c.area)!.ingredients.map((l) => l.key));
      for (const i of c.ingredients) {
        expect(linked.has(i.key), `${c.key}: ${i.key}`).toBe(true);
        expect(i.name).toBeTruthy();
      }
    }
  });

  it("older knowledge bases (no concern library) still build the old report", () => {
    const old = legacyKnowledgeBase();
    const answers: Answers = {
      name: { text: "Sam" },
      sex: { values: ["male"] },
      age: { number: 30 },
      country: { values: ["in"] },
      height: { number: 175 },
      weight: { number: 70 },
      priorities: { values: ["energy"] },
    };
    const r = buildResult(old, answers);
    expect(r.concerns).toBeUndefined();
    expect(r.areas.length).toBeGreaterThan(0);
  });
});
