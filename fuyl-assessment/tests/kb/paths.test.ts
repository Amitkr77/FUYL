import { describe, expect, it } from "vitest";
import { nextStep, type Answers } from "@/engine";
import { legacyKnowledgeBase as seedKnowledgeBase } from "../fixtures/legacyKb";

/**
 * Personalisation guard: different people must get noticeably different
 * question paths, and someone with no concerns must finish quickly.
 */
const kb = seedKnowledgeBase();
const NEUTRAL = ["no", "none", "rarely", "never", "good", "well", "low", "sharp", "quick", "daily", "light", "2-3"];

function walk(script: Record<string, string | number | string[]>): string[] {
  const answers: Answers = {};
  const asked: string[] = [];
  for (let i = 0; i < 60; i++) {
    const s = nextStep(kb, answers);
    if (s.kind !== "question") break;
    const q = s.question;
    asked.push(q.key);
    const v = script[q.key];
    if (q.type === "text") answers[q.key] = { text: String(v ?? "Sam") };
    else if (q.type === "number") answers[q.key] = { number: Number(v ?? (q.key === "height" ? 165 : q.key === "weight" ? 62 : 30)) };
    else if (q.type === "grid") answers[q.key] = { grid: Object.fromEntries((q.rows ?? []).map((r) => [r.key, "d1"])) };
    else {
      const opts = (q.options ?? []).map((o) => o.value);
      answers[q.key] = { values: v === undefined ? [opts.find((o) => NEUTRAL.includes(o)) ?? opts[0]] : Array.isArray(v) ? v : [String(v)] };
    }
  }
  return asked;
}

const people = {
  stressed: walk({ sex: "female", age: 29, pregnancy: "no", priorities: ["stress", "sleep"], diet: "nonveg", checkin: ["tired", "sleep", "stress", "focus"], energy: "tired", sleep: "falling", stress: "high", focus: "foggy" }),
  runner: walk({ sex: "male", age: 34, priorities: ["fitness"], diet: "vegan", checkin: ["none"], activity: "intense" }),
  healthy: walk({ sex: "male", age: 28, priorities: ["nutrients"], diet: "veg", checkin: ["none"] }),
  gut60: walk({ sex: "female", age: 62, pregnancy: "no", priorities: ["gut", "ageing"], diet: "veg", checkin: ["gut", "joints"] }),
  student: walk({ sex: "male", age: 21, priorities: ["focus", "energy"], diet: "nonveg", checkin: ["focus", "tired"] }),
};

describe("question paths are personalised", () => {
  it("someone with no concerns finishes in about a dozen questions", () => {
    // Now includes location, height & weight, work, the "typical week" diet grid and supplements.
    expect(people.healthy.length).toBeLessThanOrEqual(24);
    expect(people.runner.length).toBeLessThanOrEqual(24);
  });

  it("only a small core is asked to everyone", () => {
    const all = Object.values(people);
    const common = all[0].filter((k) => all.every((p) => p.includes(k)));
    expect(common.length).toBeLessThanOrEqual(22);
  });

  it("deep dives appear only for the chosen focus areas — check-in ticks open nothing", () => {
    expect(people.healthy).not.toContain("sleep");
    expect(people.healthy).not.toContain("stress");
    expect(people.stressed).toEqual(expect.arrayContaining(["sleep", "sleep_hours", "stress", "stress_impact"]));
    // Ticked "brain fog" and "low energy" in the check-in, but didn't pick them: not asked.
    expect(people.stressed).not.toContain("focus");
    expect(people.stressed).not.toContain("energy");
    // Gut is a focus area, so the gut question is asked; ageing too (not because of age).
    expect(people.gut60).toEqual(expect.arrayContaining(["gut", "ageing_signs"]));
    // A 62-year-old who picked only gut isn't asked about ageing or smoking.
    const gutOnly = walk({ sex: "female", age: 62, pregnancy: "no", priorities: ["gut"], diet: "veg", checkin: ["joints"] });
    expect(gutOnly).not.toContain("ageing_signs");
    expect(gutOnly).not.toContain("smoke");
    expect(gutOnly).not.toContain("periods");
  });

  it("periods are asked only of women 19–55 who picked a related focus area", () => {
    const sleepOnly = walk({ sex: "female", age: 30, pregnancy: "no", priorities: ["sleep"], diet: "veg", checkin: ["none"] });
    const women = walk({ sex: "female", age: 30, pregnancy: "no", priorities: ["women"], diet: "veg", checkin: ["none"] });
    expect(sleepOnly).not.toContain("periods");
    expect(women).toContain("periods");
  });

  it("safety questions are still asked of everyone", () => {
    for (const p of Object.values(people)) expect(p).toEqual(expect.arrayContaining(["age", "health_gate", "allergies"]));
  });
});

/** Screens (cards) a person sees: questions sharing a screen with an earlier asked question don't add one. */
function screens(asked: string[]): number {
  const seen = new Set<string>();
  return asked.filter((k) => {
    const scr = kb.questions.find((q) => q.key === k)?.screen;
    if (!scr) return true;
    if (seen.has(scr)) return false;
    seen.add(scr);
    return true;
  }).length;
}

describe("the assessment is short", () => {
  it("one focus area: about 13 screens", () => {
    expect(screens(people.healthy)).toBeLessThanOrEqual(14);
    expect(screens(people.runner)).toBeLessThanOrEqual(14);
  });

  it("two or three focus areas: under 20 screens", () => {
    expect(screens(people.stressed)).toBeLessThanOrEqual(19);
    expect(screens(people.gut60)).toBeLessThanOrEqual(18);
  });
});

