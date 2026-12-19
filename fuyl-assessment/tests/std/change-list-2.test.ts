/**
 * Change list 2 (19 Dec 2026): banned words in the prompt, the new number
 * rule (doses, percentages, score/BMI mismatch), failure logging, merged
 * shared supplements, and the renamed Healthy ageing concern. Re-tests
 * workbook profiles T02, T03 and T26.
 */
import { describe, expect, it } from "vitest";
import { buildFacts } from "@/std/facts";
import { assemble, checkOutput, fallbackOutput, verifyReport, type WriterOutput } from "@/std/report";
import { bannedList, systemPrompt } from "@/std/prompt";
import { WORKBOOK, concernLabel } from "@/std/rules";
import { T02, profile } from "./profiles";

const T03 = profile({ P2: "male", P1: "35-44", P4: "nonveg", PR1: { ids: ["FIT", "FOC"] }, F: { FIT: ["FIT-01"], FOC: ["FOC-03"] } });

const setup = (a: Parameters<typeof buildFacts>[0]) => {
  const f = buildFacts(a, { name: "Ananya" });
  return { f, good: () => structuredClone(fallbackOutput(f)) as WriterOutput };
};
const tap = (o: WriterOutput, pillar: string, text: string) => {
  o.s2.pillars.find((p) => p.pillar === pillar)!.tap = text;
};

describe("Fix 1: the writer sees the banned words", () => {
  it("{{BANNED_LIST}} is replaced with the workbook's full list on every prompt, plus the new WORDING lines", () => {
    const { f } = setup(T02);
    const prompt = systemPrompt(f);
    expect(prompt).not.toMatch(/\{\{\w+\}\}/);
    for (const b of WORKBOOK.safety.banned) {
      const handledByCode = /^(Doses or amounts|Competitor brand|Percentages or statistics)/.test(b.phrase);
      if (!handledByCode) expect(prompt).toContain(b.phrase);
    }
    expect(prompt).toContain(bannedList());
    const wording = prompt.slice(prompt.indexOf("WORDING"), prompt.indexOf("LIMITS"));
    expect(wording).toContain("Never use these words in any form: boost, booster, boosting, cure, treat, prevent, detox, guaranteed, proven.");
    expect(wording).toContain("Never write percentages or statistics.");
    expect(wording).toContain("If a word you want is on the banned list, use the 'say instead' wording: supports, helps maintain, commonly used for.");
    // The two new lines sit just above the banned list.
    expect(wording.indexOf("commonly used for.")).toBeLessThan(wording.indexOf(bannedList()));
    expect(prompt).toContain(
      "Never add a supplement, ingredient, condition, dose or percentage that is not in INPUT. Other numbers, such as hours or minutes in a habit, are fine.",
    );
  });
});

describe("Fix 2: number check", () => {
  it("T02: ordinary numbers in habits and pillar text are kept (7–8 hours, 1–2 litres)", () => {
    const { f, good } = setup(T02);
    const o = good();
    tap(o, "Sleep", "You sleep 5–6 hours most nights; aim for 7–8 hours with a fixed bedtime.");
    tap(o, "Nutrition", "You drink 1–2 litres of water a day; add 1–2 glasses more and 2 fruits daily.");
    o.s3.areas[0].concerns[0].lifestyle = ["Walk 10 minutes after meals", "Drink 1–2 litres more water"];
    o.s3.areas[0].concerns[0].why_line = "With 1–2 servings of fruit and veg a day, stools can harden.";
    o.quick_win = "Drink 2 glasses of warm water on waking.";
    const { failures, output } = checkOutput(f, o);
    expect(failures).toEqual([]);
    expect(output.s2.pillars.find((p) => p.pillar === "Sleep")!.tap).toContain("7–8 hours");
    expect(output.s3.areas[0].concerns[0].lifestyle).toContain("Drink 1–2 litres more water");
  });

  it("doses fail anywhere in the report, not only in sections 4 and 5", () => {
    const { f, good } = setup(T02);
    const o = good();
    tap(o, "Sleep", "Try 300 mg of magnesium at night.");
    o.s3.areas[0].concerns[0].food = ["5 g isabgol in water"];
    o.quick_win = "Take 1000 IU of vitamin D each morning.";
    const { failures } = checkOutput(f, o);
    expect(failures.map((x) => [x.rule, x.field, x.match])).toEqual([
      [2, "quick_win", "1000 IU"],
      [2, "s2.pillars.Sleep", "300 mg"],
      [2, "s3.GUT-02.food", "5 g"],
    ]);
  });

  it("percentages and statistics fail anywhere", () => {
    const { f, good } = setup(T02);
    const o = good();
    o.subline = "70% of Indians share this gap, so start small.";
    tap(o, "Stress", "Short walks can lower stress by 20 percent.");
    const { failures } = checkOutput(f, o);
    expect(failures.map((x) => [x.rule, x.field, x.match])).toEqual([
      [2, "subline", "70%"],
      [2, "s2.pillars.Stress", "20 percent"],
    ]);
  });

  it("a Wellness Score, pillar score or BMI must equal the calculated value", () => {
    const { f, good } = setup(T02);
    const nutrition = f.scores.pillars.find((p) => p.name === "Nutrition")!.score;
    const ok = good();
    ok.s2.summary = `Your Wellness Score is ${f.scores.wellness}, with room to grow.`;
    tap(ok, "Nutrition", `Your Nutrition score of ${nutrition} reflects few fruits and vegetables.`);
    ok.subline = `Your BMI of ${f.bmi!.value} sits just above the healthy range.`;
    expect(checkOutput(f, ok).failures).toEqual([]);

    const bad = good();
    bad.s2.summary = `Your Wellness Score is ${f.scores.wellness + 8}, with room to grow.`;
    tap(bad, "Nutrition", `Your Nutrition score of ${nutrition + 1} reflects few fruits and vegetables.`);
    bad.subline = "Your BMI of 23 is in the healthy range.";
    const { failures } = checkOutput(f, bad);
    expect(failures.map((x) => [x.rule, x.field, x.match])).toEqual([
      [6, "subline", "BMI of 23"],
      [6, "s2.summary", `Score is ${f.scores.wellness + 8}`],
      [6, "s2.pillars.Nutrition", `score of ${nutrition + 1}`],
    ]);
  });

  it("the old 'number must appear in the input' rule is gone", () => {
    const { f, good } = setup(T02);
    const o = good();
    tap(o, "Activity", "Aim for 3 brisk 20-minute walks this week.");
    expect(checkOutput(f, o).failures).toEqual([]);
  });
});

describe("Fix 3: every replaced field is logged with the failing word or number", () => {
  it("T26: 'cures' in one habit line is caught; only that field is replaced; the exact word is logged", () => {
    const { f, good } = setup(T02);
    const o = good();
    o.headline = "Ananya, your gut is asking for fibre";
    o.s3.areas[0].concerns[0].food = ["Papaya cures constipation fast"];
    const { output, failures, result } = checkOutput(f, o);
    expect(result).toBe("fallback_fields");
    expect(failures).toEqual([
      { rule: 1, field: "s3.GUT-02.food", text: "Papaya cures constipation fast", reason: "banned: cure", match: "cures" },
    ]);
    expect(output.s3.areas[0].concerns[0].food).toEqual(f.priorities[0].concerns[0].food);
    expect(output.headline).toBe("Ananya, your gut is asking for fibre");
  });

  it("word forms of the named banned words are all caught (boosting, Booster, Treats, detoxify)", () => {
    const { f, good } = setup(T02);
    const o = good();
    o.headline = "Ananya, start boosting your energy";
    o.subline = "A Booster for busy days.";
    o.s1.greeting = "This treats your tiredness.";
    o.s5.intro = "FUYL Complete+ helps detoxify your gut.";
    const m = checkOutput(f, o).failures.map((x) => x.match);
    expect(m).toEqual(["boosting", "Booster", "treats", "detoxify"]);
  });
});

describe("T03: normal mode still passes clean with everyday numbers", () => {
  it("fallback plus habit numbers passes; report keeps normal limits", () => {
    const { f, good } = setup(T03);
    const o = good();
    tap(o, "Activity", "You exercise on 1–2 days a week; 3 short sessions would help most.");
    expect(checkOutput(f, o).failures).toEqual([]);
    const r = assemble(f, checkOutput(f, o).output, "test");
    expect(verifyReport(f, r)).toEqual([]);
    expect(f.compact).toBe(false);
  });
});

describe("Shared supplements merge by name", () => {
  it("Isabgol (Strong for constipation, Moderate for irregular timing) shows once, with both levels", () => {
    const { f } = setup(profile({ F: { GUT: ["GUT-03", "GUT-02"] } }));
    const r = assemble(f, fallbackOutput(f), "fallback");
    if (r.s4.hidden) throw new Error("s4 hidden");
    const gut = r.s4.areas[0];
    const isabgol = gut.shared.find((s) => s.name.startsWith("Isabgol"))!;
    expect(isabgol.byConcern).toEqual([
      { concern: "constipation", evidence: "Strong" },
      { concern: "irregular bowel timing", evidence: "Moderate" },
    ]);
    expect(isabgol.evidence).toBe("Strong");
    const phgg = gut.shared.find((s) => s.name.startsWith("PHGG"))!;
    expect(phgg.byConcern).toBeUndefined();
    // Nothing repeats under a single concern.
    const sharedNames = new Set(gut.shared.map((s) => s.name));
    for (const c of gut.concerns) for (const it of c.items) expect(sharedNames.has(it.name)).toBe(false);
    // The writer is told the combined level, and the checker accepts it back.
    const o = structuredClone(fallbackOutput(f));
    expect(o.s4.areas[0].items.find((i) => i.name.startsWith("Isabgol"))!.evidence).toBe("Strong for constipation, Moderate for irregular bowel timing");
    expect(checkOutput(f, o).failures).toEqual([]);
    expect(verifyReport(f, r)).toEqual([]);
  });
});

describe("Healthy ageing option", () => {
  it("AGE-04 reads 'Long-term cell protection'", () => {
    expect(concernLabel("AGE-04")).toBe("Long-term cell protection");
  });
});
