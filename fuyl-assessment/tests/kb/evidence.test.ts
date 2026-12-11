import { describe, expect, it } from "vitest";
import { buildResult, evaluate, nextStep, priorityAreas, prune, type Answer, type Answers, type Question } from "@/engine";
import { buildContext } from "@/engine/scoring";
import { legacyKnowledgeBase as seedKnowledgeBase } from "../fixtures/legacyKb";

/**
 * Evidence guard: across many random people, the report must be built only
 * from what they actually answered.
 *   - focus areas are exactly the ones they chose
 *   - every reason, "also mentioned" item and wellness pillar points to answered questions
 *   - pillars nobody asked about are "not assessed", never scored
 *   - personal tips appear only when their condition holds
 *   - no question is shown because of the optional check-in
 */
const kb = seedKnowledgeBase();

/** Small deterministic PRNG so failures are reproducible. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const TEXTS = ["more stamina for running", "less hair fall", "my knees hurt", "just feel better", "sleep better at night", "Sam"];

function randomAnswer(q: Question, r: () => number): Answer {
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  if (q.type === "text") return { text: q.key === "name" ? "Sam" : q.key.includes("email") ? "sam@example.com" : pick(TEXTS) };
  if (q.type === "number") {
    if (q.key === "age") return { number: 19 + Math.floor(r() * 60) };
    if (q.key === "height") return { number: 150 + Math.floor(r() * 40) };
    if (q.key === "weight") return { number: 45 + Math.floor(r() * 50) };
    const min = q.min ?? 0;
    const max = q.max ?? min + 10;
    return { number: min + Math.floor(r() * (max - min + 1)) };
  }
  const opts = q.options ?? [];
  if (q.type === "grid") return { grid: Object.fromEntries((q.rows ?? []).map((row) => [row.key, pick(opts).value])) };
  if (q.type === "single") return { values: [pick(opts).value] };
  // multi: sometimes the exclusive option alone, else 1..max picks
  const exclusive = opts.filter((o) => o.exclusive);
  if (exclusive.length && r() < 0.25) return { values: [exclusive[0].value] };
  const pool = opts.filter((o) => !o.exclusive).map((o) => o.value);
  const n = 1 + Math.floor(r() * Math.min(q.maxSelect ?? 3, pool.length));
  const chosen = new Set<string>();
  while (chosen.size < n) chosen.add(pick(pool));
  return { values: [...chosen] };
}

function walk(seed: number) {
  const r = rng(seed);
  const answers: Answers = {};
  const asked: string[] = [];
  for (let i = 0; i < 120; i++) {
    const step = nextStep(kb, answers);
    if (step.kind !== "question") break;
    const q = kb.questions.find((x) => x.key === step.question.key)!;
    asked.push(q.key);
    let a = randomAnswer(q, r);
    // Keep most people past the safety stops so the full report is exercised.
    if (q.key === "pregnancy") a = { values: ["no"] };
    if (q.key === "health_gate" && r() < 0.8) a = { values: ["no"] };
    answers[q.key] = a;
  }
  return { answers, asked };
}

const PEOPLE = Array.from({ length: 300 }, (_, i) => ({ seed: i + 1, ...walk(i + 1) }));

describe("evidence-based report (300 random people)", () => {
  it("focus areas are exactly the ones chosen — nothing added", () => {
    for (const p of PEOPLE) {
      const res = buildResult(kb, p.answers);
      if (!res.showProduct) continue;
      const chosen = priorityAreas(kb, prune(kb, p.answers));
      expect(res.areas.map((a) => a.key).sort(), `seed ${p.seed}`).toEqual([...chosen].sort());
    }
  });

  it("every reason, 'also mentioned' item and wellness pillar traces to answered questions", () => {
    for (const p of PEOPLE) {
      const answers = prune(kb, p.answers);
      const answered = new Set(Object.keys(answers));
      const res = buildResult(kb, p.answers);
      for (const a of res.areas) {
        for (const k of a.evidence ?? []) expect(answered.has(k), `seed ${p.seed}: ${a.key} ← ${k}`).toBe(true);
        if (a.reasons.length) expect(a.evidence?.length, `seed ${p.seed}: ${a.key} has reasons but no evidence`).toBeGreaterThan(0);
      }
      for (const n of res.alsoNoted ?? []) {
        expect(n.reasons.length).toBeGreaterThan(0);
        expect(n.evidence.length).toBeGreaterThan(0);
        for (const k of n.evidence) expect(answered.has(k), `seed ${p.seed}: noted ${n.key} ← ${k}`).toBe(true);
        expect(res.areas.some((a) => a.key === n.key)).toBe(false);
      }
      if (res.wellness) {
        for (const pl of res.wellness.pillars) {
          expect(pl.evidence?.length, `seed ${p.seed}: pillar ${pl.key} scored without answers`).toBeGreaterThan(0);
          // A check-in tick alone never produces a score.
          expect(pl.evidence?.some((k) => k !== "checkin"), `seed ${p.seed}: pillar ${pl.key} scored from the check-in only`).toBe(true);
          for (const k of pl.evidence ?? []) expect(answered.has(k)).toBe(true);
        }
        const finding = res.findings?.points.find((x) => x.kind === "wellness")?.text ?? "";
        const of = res.wellness.pillars.length + (res.wellness.notAssessed?.length ?? 0);
        expect(finding).toContain(`${res.wellness.pillars.length} of ${of} areas`);
      }
    }
  });

  it("pillars with no answers behind them are 'not assessed', never scored", () => {
    let seenNotAssessed = 0;
    for (const p of PEOPLE) {
      const res = buildResult(kb, p.answers);
      const na = res.wellness?.notAssessed ?? [];
      seenNotAssessed += na.length;
      for (const n of na) expect(res.wellness!.pillars.some((x) => x.key === n.key)).toBe(false);
    }
    expect(seenNotAssessed).toBeGreaterThan(0);
  });

  it("personal tips appear only when their condition holds", () => {
    for (const p of PEOPLE) {
      const answers = prune(kb, p.answers);
      const ctx = buildContext(kb, answers);
      const res = buildResult(kb, p.answers);
      for (const a of res.areas) {
        const area = kb.areas.find((x) => x.key === a.key)!;
        for (const t of area.conditionalTips ?? []) {
          if (a.tips.includes(t.text)) expect(evaluate(t.when, ctx), `seed ${p.seed}: ${a.key} tip`).toBe(true);
        }
      }
    }
  });

  it("no question is shown because of the optional check-in", () => {
    for (const p of PEOPLE) {
      const { checkin: _ignored, ...withoutCheckin } = prune(kb, p.answers);
      void _ignored;
      const ctx = buildContext(kb, withoutCheckin);
      for (const key of p.asked) {
        const q = kb.questions.find((x) => x.key === key)!;
        if (q.showIf) expect(evaluate(q.showIf, ctx), `seed ${p.seed}: ${key} depends on the check-in`).toBe(true);
      }
    }
  });

  it("the focus-area question allows at most 3", () => {
    for (const p of PEOPLE) expect((p.answers.priorities?.values ?? []).length).toBeLessThanOrEqual(3);
  });
});
