import { describe, expect, it } from "vitest";
import { buildResult, nextStep, prune, type Answers, type KnowledgeBase } from "@/engine";
import { likelyGaps } from "@/engine/findings";
import { checkKnowledgeBase } from "@/engine";
import { KnowledgeBaseSchema } from "@/kb/schema";
import { legacyKnowledgeBase as seedKnowledgeBase } from "../fixtures/legacyKb";

/**
 * Gap-driven questions: after the 4-row food check, questions with a `gap`
 * condition are asked when that nutrient looks low — only when the setting
 * is on. Off, the flow is exactly as before.
 */
const off = seedKnowledgeBase();
const on: KnowledgeBase = { ...off, settings: { ...off.settings, gapQuestions: true } };

type Script = Record<string, Answers[string]>;

const priya: Script = {
  name: { text: "Priya" },
  sex: { values: ["female"] },
  age: { number: 29 },
  country: { values: ["in"] },
  priorities: { values: ["energy", "skin"] },
  diet: { values: ["vegan"] },
  diet_week: { grid: { grains: "d2", protein: "w3", veg: "d1", fruits: "w1" } },
  sun: { values: ["rarely"] },
  periods: { values: ["heavy"] },
  tea_meals: { values: ["usually"] },
  nuts_seeds: { values: ["never"] },
};

const rohan: Script = {
  name: { text: "Rohan" },
  sex: { values: ["male"] },
  age: { number: 34 },
  country: { values: ["in"] },
  priorities: { values: ["fitness", "sleep"] },
  diet: { values: ["nonveg"] },
  diet_week: { grid: { grains: "d2", protein: "d2", veg: "d1", fruits: "d1" } },
  sun: { values: ["lots"] },
};

/** Answer every question in order: scripted, else the "none"/last option. */
function walk(kb: KnowledgeBase, script: Script) {
  const answers: Answers = {};
  const asked: string[] = [];
  for (let i = 0; i < 80; i++) {
    const step = nextStep(kb, answers);
    if (step.kind !== "question") break;
    const q = step.question;
    expect(asked, `asked ${q.key} twice`).not.toContain(q.key);
    asked.push(q.key);
    answers[q.key] =
      script[q.key] ??
      (q.type === "text"
        ? { text: "x" }
        : q.type === "number"
          ? { number: 30 }
          : q.type === "grid"
            ? { grid: Object.fromEntries((q.rows ?? []).map((r) => [r.key, "d1"])) }
            : { values: [(q.options!.find((o) => o.exclusive) ?? q.options!.at(-1))!.value] });
  }
  return { asked, answers };
}

describe("gap-driven questions", () => {
  it("are never asked while the setting is off", () => {
    for (const p of [priya, rohan]) {
      const { asked } = walk(off, p);
      expect(asked).not.toContain("tea_meals");
      expect(asked).not.toContain("nuts_seeds");
    }
    expect(walk(off, rohan).asked).not.toContain("sun");
  });

  it("follow the food check when on: a vegan with low iron gets tea-with-meals, a meat-eater gets sunlight", () => {
    const p = walk(on, priya);
    expect(p.asked).toEqual(expect.arrayContaining(["tea_meals", "nuts_seeds", "sun", "periods"]));
    // Asked after the food check, never before it.
    expect(p.asked.indexOf("tea_meals")).toBeGreaterThan(p.asked.indexOf("diet_week"));
    const r = walk(on, rohan);
    expect(r.asked).toContain("sun");
    expect(r.asked.indexOf("sun")).toBeGreaterThan(r.asked.indexOf("diet_week"));
  });

  it("keep their answers through prune (no loop), even when asked out of order", () => {
    const { answers } = walk(on, rohan);
    const kept = prune(on, answers);
    expect(kept.sun).toEqual(rohan.sun);
    expect(nextStep(on, answers).kind).toBe("complete");
  });

  it("use the food check only, so a follow-up answer can't hide its own question", () => {
    const { answers } = walk(on, priya);
    const before = likelyGaps(on, { ...answers, nuts_seeds: { values: ["never"] } });
    const after = likelyGaps(on, { ...answers, nuts_seeds: { values: ["d1"] } });
    expect([...after!]).toEqual([...before!]);
    expect(prune(on, { ...answers, nuts_seeds: { values: ["d1"] } }).nuts_seeds).toEqual({ values: ["d1"] });
  });

  it("feed the report: sharper reasons, and nuts count in the food estimate", () => {
    const { answers } = walk(on, priya);
    const gaps = buildResult(on, answers).gaps!;
    const iron = gaps.items.find((i) => i.key === "iron")!;
    expect(iron.reasons).toContain("You usually have tea or coffee with meals, which cuts how much iron you absorb");
    const vitE = (a: Answers) => buildResult(on, a).nutrients!.rows.find((r) => r.key === "vitamin-e")!.diet!;
    expect(vitE({ ...answers, nuts_seeds: { values: ["d1"] } })).toBeGreaterThan(vitE(answers));
  });

  it("says when plenty of sun likely makes up for low vitamin D from food", () => {
    const { answers } = walk(on, rohan);
    const d = buildResult(on, answers).gaps!.items.find((i) => i.key === "vitamin-d3");
    if (d) expect(d.reasons[0]).toMatch(/plenty of sun/);
  });

  it("mentions supplements the person already takes", () => {
    const { answers } = walk(on, { ...priya, supplements: { values: ["b12"] } });
    const b12 = buildResult(on, answers).gaps!.items.find((i) => i.key === "vitamin-b12")!;
    expect(b12.reasons[0]).toMatch(/already take a B12 supplement/);
  });

  it("pass the schema and the KB checker", () => {
    expect(KnowledgeBaseSchema.safeParse(on).success).toBe(true);
    expect(checkKnowledgeBase(off).filter((i) => i.severity === "error")).toEqual([]);
  });
});
