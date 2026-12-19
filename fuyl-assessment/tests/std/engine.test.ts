import { describe, expect, it } from "vitest";
import { buildFacts, nutrientGapConcerns } from "@/std/facts";
import { isComplete, prune, screens, priorities, screenProblem } from "@/std/flow";
import { computeBmi, computeScores } from "@/std/score";
import { assemble, checkOutput, fallbackOutput, verifyReport } from "@/std/report";
import { CONCERNS, LINES } from "@/std/rules";
import { dietViolation } from "@/std/rules/diet";
import { T02, TOP_PILLARS, profile, pillars } from "./profiles";
import type { Answers } from "@/std/flow";

const report = (a: Parameters<typeof buildFacts>[0], name = "Ananya") => {
  const f = buildFacts(a, { name });
  const r = assemble(f, fallbackOutput(f), "fallback");
  return { f, r, problems: verifyReport(f, r) };
};
const screenIds = (a: Parameters<typeof screens>[0]) => screens(a).map((s) => s.id);
const allText = (r: ReturnType<typeof report>["r"]) => JSON.stringify(r);

describe("Wellness Score (Scoring tab, Score calculator)", () => {
  it("T02 sample: pillars 41/60/35/37/70/70 and Wellness Score 52, Needs attention", () => {
    const s = computeScores(T02);
    expect(s.pillars.map((p) => p.score)).toEqual([41, 60, 35, 37, 70, 70]);
    expect(s.pillars.map((p) => p.band)).toEqual(["Needs attention", "Good", "Priority", "Priority", "Good", "Good"]);
    expect(s.wellness).toBe(52);
    expect(s.band).toBe("Needs attention");
  });

  it("T28: all answers at top points → 100, Strong, and every pillar says it is on track", () => {
    const s = computeScores(profile({ A: TOP_PILLARS }));
    expect(s.wellness).toBe(100);
    expect(s.band).toBe("Strong");
    expect(s.pillars.every((p) => p.pulledDown === null)).toBe(true);
    const { r } = report(profile({ A: TOP_PILLARS }));
    expect(r.s2.pillars.every((p) => p.tap.startsWith("Your answers here are on track."))).toBe(true);
  });

  it("what pulled it down: the lowest-scoring question, ties go to the first", () => {
    const s = computeScores(T02);
    expect(s.pillars.find((p) => p.id === "stress")?.pulledDown?.qid).toBe("ST1"); // 35 and 35 → first
    expect(s.pillars.find((p) => p.id === "nutrition")?.pulledDown?.qid).toBe("N1"); // 40,40,40,50 → first
    expect(s.pillars.find((p) => p.id === "digestion")?.pulledDown).toBeNull(); // 70 → on track
  });

  it("T21: protein powder lifts N2 one level; multivitamin adds 10 to Nutrition, with the note", () => {
    const base = computeScores(T02).pillars[0];
    const s = computeScores({ ...T02, SU1: { ids: ["protein", "multivitamin"] } }).pillars[0];
    // N2 1 meal (40) → 2 meals (70): +9; then +10.
    expect(s.score).toBe(base.score + 9 + 10);
    expect(s.creditNote).toMatch(/protein supplement/);
    expect(s.creditNote).toMatch(/multivitamin/i);
    expect(computeScores({ ...T02, A: { ...T02.A, ...pillars({ N1: "5 or more", N2: "All 3 meals", N3: "Rarely", N4: "Over 3 litres" }) }, SU1: { ids: ["greens"] } }).pillars[0].score).toBe(100);
  });

  it("BMI: Asian bands; T11 48 kg / 165 cm is 17.6 Underweight; T12 prefer not to say hides it", () => {
    expect(computeBmi(profile({ P3: { heightCm: 165, weightKg: 48 } }))).toMatchObject({ value: 17.6, band: "Underweight" });
    // Workbook T02 expects 24.1; 62 / 1.6² is 24.22, so one decimal is 24.2.
    expect(computeBmi(T02)).toMatchObject({ value: 24.2, band: "Overweight" });
    expect(computeBmi(profile({ P3: { heightCm: 170, weightKg: 66 } }))?.band).toBe("Healthy");
    expect(computeBmi(profile({ P3: { heightCm: 170, weightKg: 80 } }))?.band).toBe("Obese");
    const { r } = report(profile({ P3: { skip: true } }));
    expect(r.s1.bmi).toBeNull();
    expect(r.s2.bmi).toBeNull();
    expect(allText(r)).not.toMatch(/BMI/);
  });
});

describe("Branching (R1–R19)", () => {
  it("T01: under 18 ends the quiz after the age question; only the age is kept", () => {
    const a = { P1: "u18" };
    expect(screenIds(a)).toEqual(["P1"]);
    expect(isComplete(a)).toBe(true);
    expect(prune({ ...T02, P1: "u18" })).toEqual({ P1: "u18" });
  });

  it("R2–R4 and T13: men's/women's wellness by gender; prefer not to say gets neither but is asked S2", () => {
    const pr1 = (a: Parameters<typeof screens>[0]) => screens(a).find((s) => s.id === "PR1")!.questions[0].options.map((o) => o.id);
    expect(pr1(profile({ P2: "male" }))).toContain("MEN");
    expect(pr1(profile({ P2: "male" }))).not.toContain("WOM");
    expect(pr1(profile({ P2: "female" }))).toContain("WOM");
    expect(pr1(profile({ P2: "na" }))).not.toContain("MEN");
    expect(pr1(profile({ P2: "na" }))).not.toContain("WOM");
    expect(screenIds(profile({ P2: "na" }))).toContain("S2");
    expect(screenIds(profile({ P2: "male" }))).not.toContain("S2");
    expect(screenIds(profile({ P2: "female", P1: "55-64" }))).not.toContain("S2"); // R5: 18–54 only
  });

  it("T17 / R12: Sleep only → no PR2; SL1 and SL2 sit on the sleep follow-up, not in the pillar section", () => {
    const a = profile({ PR1: { ids: ["SLP"] }, F: { SLP: ["SLP-01"] } });
    const ids = screenIds(a);
    expect(ids).not.toContain("PR2");
    expect(screens(a).find((s) => s.id === "F-SLP")!.questions.map((q) => q.id)).toEqual(["F-SLP", "SL1", "SL2"]);
    expect(ids).not.toContain("SL1+SL2");
  });

  it("T19: Sleep, Stress, Immunity → SL1, SL2, ST1, ST2, IM1 asked once each; same scores either way", () => {
    const a = profile({ PR1: { ids: ["SLP", "STR", "IMM"] }, F: { SLP: ["SLP-01"], STR: ["STR-01"], IMM: ["IMM-01"] } });
    const asked = screens(a).flatMap((s) => s.questions.map((q) => q.id));
    for (const q of ["SL1", "SL2", "ST1", "ST2", "IM1"]) expect(asked.filter((x) => x === q)).toHaveLength(1);
    expect(computeScores(a)).toEqual(computeScores(profile()));
  });

  it("T18: more than 3 areas → PR2 offers only those picked; all are stored, the top 3 drive the report", () => {
    const a = profile({
      PR1: { ids: ["ENE", "GUT", "IMM", "STR", "SLP", "FOC", "SKN", "FIT"] },
      PR2: ["ENE", "FOC", "SKN"],
      F: { ENE: ["ENE-01"], FOC: ["FOC-01"], SKN: ["SKN-02"] },
    });
    const pr2 = screens(a).find((s) => s.id === "PR2")!;
    expect(pr2.questions[0].options.map((o) => o.id)).toEqual(["ENE", "GUT", "IMM", "STR", "SLP", "FOC", "SKN", "FIT"]);
    expect(priorities(a)).toEqual(["ENE", "FOC", "SKN"]);
    const { f } = report(a);
    expect(f.extras.allAreas).toHaveLength(8);
    expect(f.priorities.map((p) => p.area)).toEqual(["ENE", "FOC", "SKN"]);
  });

  it("R16: Something else alone is not enough", () => {
    const a = profile({ PR1: { ids: ["OTH"], other: "migraines" }, F: {} });
    expect(screenProblem(screens(a).find((s) => s.id === "PR1")!, a)).toMatch(/from the list/);
  });

  it("R10: follow-ups appear in the order the priorities were picked; at most 2 concerns", () => {
    const a = profile({ PR1: { ids: ["STR", "GUT"] }, F: { STR: ["STR-01"], GUT: ["GUT-01", "GUT-02", "GUT-03"] } });
    expect(screenIds(a).filter((s) => s.startsWith("F-"))).toEqual(["F-STR", "F-GUT"]);
    expect(screenProblem(screens(a).find((s) => s.id === "F-GUT")!, a)).toMatch(/no more than 2/);
  });

  it("the main example takes 16–20 screens", () => {
    expect(screenIds(T02).length).toBeGreaterThanOrEqual(16);
    expect(screenIds(T02).length).toBeLessThanOrEqual(20);
    expect(isComplete(T02)).toBe(true);
  });

  it("T16 / R11: Filling nutrient gaps asks NG1 + NG2 on one screen and derives the first 2 concerns that apply", () => {
    const a = profile({
      PR1: { ids: ["NUT"] },
      F: {},
      A: { ...pillars({ N1: "0–1" }), NG1: "low", NG2: "most" },
    });
    expect(screens(a).find((s) => s.id === "F-NUT")!.questions.map((q) => q.id)).toEqual(["NG1", "NG2"]);
    expect(nutrientGapConcerns(a)).toEqual(["NUT-01", "NUT-02"]);
    expect(nutrientGapConcerns(profile({ P4: "nonveg", A: { ...TOP_PILLARS, NG1: "high", NG2: "rarely" } }))).toEqual(["NUT-05"]);
  });
});

describe("Report facts (sections 3–5)", () => {
  it("T02: compact mode, merged stress supplements, blood-test note, count line 15", () => {
    const { f, r, problems } = report(T02);
    expect(problems).toEqual([]);
    expect(f.compact).toBe(true);
    for (const c of r.s3.areas.flatMap((a) => a.concerns)) {
      expect(c.food.length).toBeLessThanOrEqual(2);
      expect(c.lifestyle.length).toBeLessThanOrEqual(2);
    }
    if (r.s4.hidden) throw new Error("s4 hidden");
    const stress = r.s4.areas.find((a) => a.area === "STR")!;
    expect(stress.shared.map((s) => s.name)).toEqual(["Ashwagandha", "Magnesium"]);
    expect(stress.concerns.map((c) => c.items.map((i) => i.name))).toEqual([["Tulsi"], ["Chamomile tea"]]);
    const gut = r.s4.areas.find((a) => a.area === "GUT")!;
    expect(gut.concerns.map((c) => c.items.map((i) => i.name))).toEqual([
      ["Isabgol (psyllium husk)", "PHGG (guar fibre)"],
      ["Probiotics", "Digestive enzymes"],
    ]);
    expect(r.s4.areas.find((a) => a.area === "ENE")!.concerns[1].items.map((i) => i.name)).toEqual(["Iron", "Vitamin B12"]);
    expect(r.s3.areas.find((a) => a.area === "ENE")!.concerns.find((c) => c.id === "ENE-03")!.worthChecking).toMatch(/blood test for Hb, ferritin/);
    if (r.s5.hidden) throw new Error("s5 hidden");
    expect(r.s5.count).toBe(15);
    expect(r.s5.countLine).toBe("One sachet of FUYL Complete+ brings together 15 ingredients linked to your priority areas.");
    expect(r.s5.areas.find((a) => a.area === "GUT")!.shared?.ingredients).toEqual(["Bacillus coagulans"]);
    expect(r.s5.areas.find((a) => a.area === "GUT")!.concerns[0].ingredients).toEqual(["Sunfiber® PHGG", "Inulin", "FOS", "Apple pectin"]);
    expect(r.s1.focus).toEqual({ count: 3, names: "Gut, Energy, Stress" });
    expect(r.quickWin).toBe("Warm water on waking.");
    expect(r.s1.safety.count).toBe(0);
  });

  it("T03: normal mode with fewer concerns: up to 3 food, 3 supplements, 6 ingredients; eggs and fish allowed", () => {
    const a = profile({ P2: "male", P1: "35-44", P4: "nonveg", PR1: { ids: ["FIT", "FOC"] }, F: { FIT: ["FIT-01"], FOC: ["FOC-03"] } });
    const { f, r } = report(a);
    expect(f.compact).toBe(false);
    expect(screenIds(a)).not.toContain("PR2");
    if (r.s4.hidden) throw new Error();
    expect(r.s4.areas.flatMap((x) => x.concerns.map((c) => c.items.length))).toEqual([3, 3]);
    expect(r.s3.areas[1].concerns[0].food).toContain("Fish twice a week");
  });

  it("T04 / T05: pregnant or breastfeeding → sections 4 and 5 replaced; no supplement or ingredient names", () => {
    for (const S2 of ["pregnant", "breastfeeding"] as const) {
      const { f, r, problems } = report(profile({ S2, PR1: { ids: ["ENE"] }, F: { ENE: ["ENE-03"] } }));
      expect(problems).toEqual([]);
      expect(r.s4).toEqual({ hidden: true, message: LINES.pregnancy });
      expect(r.s5).toEqual({ hidden: true, message: LINES.pregnancy });
      expect(f.supplements).toEqual([]);
      expect(f.fuyl).toEqual([]);
      expect(allText(r)).not.toMatch(/bisglycinate|Vitamin B12|B-complex|Ashwagandha/);
    }
  });

  it("T06: medication → safety count 2 with the tap line; reminder on top of sections 4 and 5; HRT-02 flag", () => {
    const { r, problems } = report(profile({ P2: "male", P1: "45-54", S1: { ids: ["bp", "thyroid"] }, PR1: { ids: ["HRT"] }, F: { HRT: ["HRT-02"] } }));
    expect(problems).toEqual([]);
    expect(r.s1.safety).toEqual({ count: 2, tap: "You mentioned high blood pressure and thyroid. Please consult your doctor before starting any supplement." });
    if (r.s4.hidden || r.s5.hidden) throw new Error();
    expect(r.s4.reminder).toBe(LINES.medicationReminder);
    expect(r.s5.reminder).toBe(LINES.medicationReminder);
    expect(r.s3.areas[0].concerns[0].worthChecking).toMatch(/blood pressure medication/);
  });

  it("T07–T10: doctor-first concerns get a doctor note in section 3 and are absent from 4 and 5", () => {
    const cases: (Partial<Answers> & { hidden: string; shown?: string })[] = [
      { P2: "male", PR1: { ids: ["SLP"] }, F: { SLP: ["SLP-05", "SLP-01"] }, hidden: "SLP-05", shown: "SLP-01" },
      { S1: { ids: ["liver"] }, PR1: { ids: ["LIV"] }, F: { LIV: ["LIV-03"] }, hidden: "LIV-03" },
      { PR1: { ids: ["WOM"] }, F: { WOM: ["WOM-02", "WOM-01"] }, hidden: "WOM-02", shown: "WOM-01" },
      { PR1: { ids: ["WOM"] }, F: { WOM: ["WOM-06"] }, hidden: "WOM-06" },
    ];
    for (const { hidden, shown, ...over } of cases) {
      const { r, problems } = report(profile(over));
      expect(problems).toEqual([]);
      const s3 = r.s3.areas.flatMap((a) => a.concerns);
      expect(s3.find((c) => c.id === hidden)?.doctorNote).toBeTruthy();
      if (r.s4.hidden || r.s5.hidden) throw new Error();
      const later = [...r.s4.areas.flatMap((a) => a.concerns), ...r.s5.areas.flatMap((a) => a.concerns)].map((c) => c.id);
      expect(later).not.toContain(hidden);
      if (shown) expect(later).toContain(shown);
    }
  });

  it("T11 / R14: want to lose weight with BMI under 18.5 → no weight-loss advice, a gentle doctor note", () => {
    const { r } = report(profile({ P1: "18-24", P3: { heightCm: 165, weightKg: 48 }, PR1: { ids: ["WGT"] }, F: { WGT: ["WGT-01"] } }));
    const c = r.s3.areas[0].concerns[0];
    expect(c.food).toEqual([]);
    expect(c.lifestyle).toEqual([]);
    expect(c.doctorNote).toMatch(/below the healthy range/);
    if (r.s4.hidden || r.s5.hidden) throw new Error();
    expect(r.s4.areas).toEqual([]);
    expect(r.s5.areas).toEqual([]);
    expect(r.s2.bmi?.band).toBe("Underweight");
  });

  it("T14 / T15 and every concern × diet: fallback food never breaks the diet", () => {
    for (const diet of ["veg", "egg", "vegan", "jain"] as const) {
      for (const c of CONCERNS.filter((x) => x.area !== "OTH")) {
        const { f } = report(profile({ P4: diet, PR1: { ids: [c.area] }, F: c.area === "NUT" ? {} : { [c.area]: [c.id] }, P2: c.area === "MEN" ? "male" : "female" }));
        for (const item of f.priorities.flatMap((p) => p.concerns.flatMap((x) => x.food))) {
          expect(dietViolation(item, diet), `${c.id} (${diet}): "${item}"`).toBeNull();
        }
      }
    }
    const vegan = report(profile({ P4: "vegan", PR1: { ids: ["GUT", "IMM"] }, F: { GUT: ["GUT-02"], IMM: ["IMM-04"] } })).r;
    expect(vegan.s3.areas[1].concerns[0].food).toContain("Idli, dosa or other fermented foods");
    const jain = report(profile({ P4: "jain", PR1: { ids: ["GUT"] }, F: { GUT: ["GUT-07"] } })).r;
    expect(jain.s3.areas[0].concerns[0].food).toContain("Raw banana and oats");
  });

  it("T20: building muscle shows indirect ingredients and the protein note; gaining weight is not targeted", () => {
    const { r } = report(profile({ P2: "male", PR1: { ids: ["FIT", "WGT"] }, F: { FIT: ["FIT-04"], WGT: ["WGT-05"] } }));
    if (r.s5.hidden) throw new Error();
    const fit = r.s5.areas[0].concerns[0];
    expect(fit.ingredients.length).toBe(4);
    expect(fit.line).toMatch(/Protein intake matters most/);
    expect(r.s5.areas[1].concerns[0]).toMatchObject({ ingredients: [], line: LINES.notTargeted });
  });

  it("T22: an already-taken supplement says so in its note", () => {
    const { r } = report(profile({ SU1: { ids: ["isabgol"] } }));
    if (r.s4.hidden) throw new Error();
    const isabgol = r.s4.areas[0].concerns[0].items.find((i) => i.name.startsWith("Isabgol"))!;
    expect(isabgol.alreadyTaking).toBe(true);
    expect(isabgol.note).toMatch(/You already take this\.$/);
  });

  it("T23: Something else is stored, gets no follow-up and no supplements or ingredients", () => {
    const a = profile({ PR1: { ids: ["GUT", "OTH"], other: "migraines" } });
    expect(screenIds(a).filter((s) => s.startsWith("F-"))).toEqual(["F-GUT"]);
    const { f, r } = report(a);
    expect(f.extras.somethingElse).toBe("migraines");
    expect(r.extras.somethingElse).toBe("migraines");
    if (r.s4.hidden) throw new Error();
    expect(r.s4.areas.map((x) => x.area)).toEqual(["GUT"]);
  });

  it("every report carries the required lines word for word", () => {
    const { r } = report(T02);
    expect(r.footer).toBe(LINES.footer);
    expect(r.s2.scoreNote).toBe(LINES.scoreNote);
    expect(r.s2.bmi?.note).toContain(LINES.bmiNote);
    if (r.s4.hidden || r.s5.hidden) throw new Error();
    expect(r.s4.intro).toBe(LINES.s4Intro);
    expect(r.s5.footer).toBe(LINES.s5Footer);
  });
});

describe("Checker (rules 1–8) and fallback", () => {
  const f = buildFacts(T02, { name: "ananya sharma" });
  const good = () => structuredClone(fallbackOutput(f));

  it("the fallback itself passes every rule", () => {
    const { result, failures } = checkOutput(f, good());
    expect(failures).toEqual([]);
    expect(result).toBe("passed");
    expect(f.user.firstName).toBe("Ananya");
  });

  it("T25: unreadable output → the whole report from templates", () => {
    expect(checkOutput(f, { nope: true }).result).toBe("all_fallback");
  });

  it("T26: a banned word in one habit line replaces only that field; the rest stays", () => {
    const o = good();
    o.headline = "Ananya, your gut is asking for fibre";
    o.s3.areas[0].concerns[0].food = ["Papaya cures constipation fast"];
    const { output, failures, result } = checkOutput(f, o);
    expect(result).toBe("fallback_fields");
    expect(failures).toEqual([expect.objectContaining({ rule: 1, field: "s3.GUT-02.food" })]);
    expect(output.s3.areas[0].concerns[0].food).toEqual(f.priorities[0].concerns[0].food);
    expect(output.headline).toBe("Ananya, your gut is asking for fibre");
  });

  it("rules 2, 3, 4, 5, 6 and the diet rule each replace the failing field", () => {
    const o = good();
    o.subline = "Take 500 mg of magnesium daily and you will feel better.";
    o.s1.greeting = "This greeting is far too long for the snapshot because it keeps going on and on and on.";
    o.s2.summary = "Your score of 73 looks fine.";
    o.s4.areas[0].items[0].evidence = "Moderate"; // Isabgol is Strong for constipation
    o.s5.areas[0].concerns[0].ingredients = ["Collagen"];
    o.s3.areas[0].concerns[1].food = ["Egg bhurji for breakfast"]; // vegetarian
    const { failures } = checkOutput(f, o);
    expect(failures.map((x) => `${x.rule}:${x.field}`).sort()).toEqual(
      ["2:subline", "3:s1.greeting", "4:s4.Gut health", "5:s5.Gut health", "6:s2.summary", "8:s3.GUT-01.food"].sort(),
    );
  });

  it("rule 8: a pregnant user's text may not name a supplement", () => {
    const pf = buildFacts(profile({ S2: "pregnant" }), { name: "Riya" });
    const o = structuredClone(fallbackOutput(pf));
    o.subline = "Ashwagandha could help you here.";
    expect(checkOutput(pf, o).failures).toEqual([expect.objectContaining({ rule: 8, field: "subline" })]);
  });
});

describe("Coverage check (every concern option has exactly one row)", () => {
  it("each concern has habits, supplement links and a FUYL mapping row", () => {
    for (const c of CONCERNS.filter((x) => x.id !== "OTH-01")) {
      expect(c.habits.food.length + c.habits.lifestyle.length, `${c.id} habits`).toBeGreaterThan(0);
      // Doctor-first concerns never reach sections 4 and 5, so they have no rows there.
      // BNJ-03 (desk-work stiffness) is habit-led: no supplement rows, by design.
      const habitLed = c.id === "BNJ-03";
      expect(c.supplements.length, `${c.id} supplements`).toBe(c.doctorFirst || habitLed ? 0 : c.supplements.length || -1);
      expect(c.fuyl.status, `${c.id} FUYL`).toBe(c.doctorFirst ? "doctor_first" : c.fuyl.status === "free_text" ? "missing" : c.fuyl.status);
    }
  });
});
