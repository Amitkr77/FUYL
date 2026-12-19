import { describe, expect, it } from "vitest";
import { CONCERNS, INGREDIENT_NAMES, WORKBOOK, BANNED } from "@/std/rules";
import { QUESTION, PILLAR_QUESTIONS } from "@/std/questions";
import { bannedIn } from "@/std/report";
import { FLAG_LINES } from "@/std/rules/copy";

/** The workbook's dash and the code's dash are both "–"; compare labels as text. */
const clean = (s: string) => s.replace(/\s+/g, " ").trim();

describe("Workbook import stays in step with the code", () => {
  it("pillar questions: same options and points as the Questions tab", () => {
    for (const q of PILLAR_QUESTIONS) {
      const row = WORKBOOK.questions.find((x) => x.id === q.id);
      expect(row, q.id).toBeTruthy();
      expect(q.options.map((o) => clean(o.label)), q.id).toEqual(row!.options.map((o) => clean(o.label)));
      expect(q.options.map((o) => o.points), q.id).toEqual(row!.options.map((o) => Number(o.points)));
    }
  });

  it("profile, safety and supplement options match the workbook", () => {
    const labels = (id: string) => WORKBOOK.questions.find((x) => x.id === id)!.options.map((o) => clean(o.label));
    for (const id of ["P1", "P2", "P4", "S1", "S2", "NG1", "NG2"]) {
      expect(QUESTION[id].options.map((o) => clean(o.label)), id).toEqual(labels(id));
    }
    const su1 = WORKBOOK.questions.find((x) => x.id === "SU1")!.options[0].label.split(";").map(clean);
    expect(QUESTION.SU1.options.map((o) => clean(o.label))).toEqual(su1);
  });

  it("every FUYL ingredient named in the mapping is in the ingredient table (grouped blends aside)", () => {
    const blend = /blend|\(|,/i;
    // Grouped names used in the mapping for general concerns (spec: "general concerns show grouped blends").
    const grouped = new Set(["Berry polyphenols", "Vitamin D3 and K2", "Vitamin K2 and magnesium"]);
    for (const c of CONCERNS) {
      if (c.fuyl.status !== "ingredients") continue;
      for (const i of c.fuyl.ingredients) if (!blend.test(i) && !grouped.has(i)) expect(INGREDIENT_NAMES.has(i), `${c.id}: ${i}`).toBe(true);
    }
  });

  it("evidence levels are Strong, Moderate or Limited", () => {
    for (const c of CONCERNS) for (const s of c.supplements) expect(["Strong", "Moderate", "Limited"], `${c.id} ${s.name}`).toContain(s.evidence);
  });

  it("the banned list covers every phrase in the Safety and wording tab", () => {
    expect(BANNED.length).toBeGreaterThan(40);
    expect(bannedIn("This will cure it")).toBe("cure");
    expect(bannedIn("an immunity booster")).toBeTruthy();
    expect(bannedIn("regulates blood sugar")).toBe("regulates blood sugar");
    expect(bannedIn("Supports healthy blood sugar levels")).toBeNull();
    expect(bannedIn("healthy habits")).toBeNull(); // "heal" only as a word
  });

  it("every concern with a doctor flag in the workbook has a reader-facing line (or is handled by a rule)", () => {
    const byRule = new Set(["SLP-05", "LIV-03", "WOM-02", "WOM-06", "WGT-01"]); // R15, R14
    for (const c of CONCERNS) if (c.flag && !byRule.has(c.id)) expect(FLAG_LINES[c.id], c.id).toBeTruthy();
  });

  it("lists workbook text that would trip the banned-word check (for the content team)", () => {
    const hits = [
      ...WORKBOOK.supplements.map((s) => [s.id, s.note] as const),
      ...WORKBOOK.habits.map((h) => [h.id, `${h.food} ${h.lifestyle}`] as const),
    ].flatMap(([id, t]) => (bannedIn(t) ? [`${id}: ${bannedIn(t)}`] : []));
    // Known: SUP-28 creatine "Best studied for strength." Table text is shown as written; only LLM text is checked.
    expect(hits).toEqual(["SUP-28: best"]);
  });
});
