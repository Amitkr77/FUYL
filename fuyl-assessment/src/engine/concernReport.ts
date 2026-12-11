import type { AssessmentResult, DietFood, Evidence, ResultConcern } from "./types";

/**
 * Shared pieces of the concern-based summary (web page, PDF and email), so the
 * three always say the same thing.
 */

/** Reports from the concern-based assessment use the four-section summary, PDF and email. */
export function isConcernReport(result: AssessmentResult): boolean {
  return Boolean(result.concerns?.length || result.otherGoal);
}

/** "Riya, your report focuses on X, Y and Z, with an overall health score of 62/100." */
export function concernTakeaway(result: AssessmentResult): string {
  const titles = (result.concerns ?? []).map((c) => c.title.toLowerCase());
  if (!titles.length && result.otherGoal) titles.push(`“${result.otherGoal.text}”`);
  const focus = titles.length <= 1 ? titles.join("") : `${titles.slice(0, -1).join(", ")} and ${titles.at(-1)}`;
  const name = result.name;
  return `${name ? `${name}, your` : "Your"} report focuses on ${focus}${result.wellness ? `, with an overall health score of ${result.wellness.score}/100` : ""}.`;
}

type Variant = "noMeat" | "noEgg" | "noDairy" | "noRoots";
/** Which versions each diet uses, nearest first. */
const DIET_ORDER: Record<string, Variant[]> = {
  nonveg: [],
  eggetarian: ["noMeat"],
  veg: ["noEgg", "noMeat"],
  jain: ["noRoots", "noEgg", "noMeat"],
  vegan: ["noDairy", "noEgg", "noMeat"],
};

/** Food tips for this diet (unknown diet → as written). A version set to null drops the tip. */
export function foodsForDiet(foods: DietFood[], diet: string | undefined): string[] {
  const order = DIET_ORDER[diet ?? "nonveg"] ?? [];
  return foods.flatMap((f) => {
    if (typeof f === "string") return [f];
    for (const v of order) if (f[v] !== undefined) return f[v] === null ? [] : [f[v] as string];
    return [f.text];
  });
}

/** Supplements-question answers → the section 3 supplement names they mean ("herbal" is too broad to match). */
const TAKING: Record<string, RegExp> = {
  multi: /multivitamin/i,
  vitd: /\bvitamin d3?\b/i,
  b12: /\bb12\b/i,
  iron: /^iron\b/i,
  calcium: /\bcalcium\b/i,
  omega3: /omega-3|fish oil/i,
  protein: /^protein/i,
};

/** True when one of the person's current supplements is this one. */
export function alreadyTaking(name: string, taking: string[]): boolean {
  return taking.some((t) => TAKING[t]?.test(name));
}

export type ConcernIngredient = ResultConcern["ingredients"][number];

/** COMPLETE+ ingredients across all concerns, once each, with the concerns they're for (most shared first). */
export function concernIngredients(concerns: ResultConcern[]): { ing: ConcernIngredient; for: string[] }[] {
  const byKey = new Map<string, { ing: ConcernIngredient; for: string[] }>();
  for (const c of concerns)
    for (const ing of c.ingredients) {
      const cur = byKey.get(ing.key);
      if (cur) {
        if (!cur.for.includes(c.title)) cur.for.push(c.title);
      } else byKey.set(ing.key, { ing, for: [c.title] });
    }
  return [...byKey.values()].sort((a, b) => b.for.length - a.for.length);
}

/** Ingredient name without a trailing "(…)" note. */
export const shortName = (n: string) => n.replace(/\s*\(.*\)$/, "");

/** Dose line: "50 mg", or "In Prebiotics · 1,600 mg". */
export const doseLine = (i: ConcernIngredient) => i.dose ?? (i.blendDose ? `In ${i.blend} · ${i.blendDose}` : i.blend);

export const EVIDENCE_LABEL: Record<Evidence, string> = {
  strong: "Strong evidence",
  moderate: "Moderate evidence",
  weak: "Weak evidence",
};

export const EVIDENCE_LEGEND: { level: string; text: string }[] = [
  { level: "Strong", text: "consistent results in several good human trials" },
  { level: "Moderate", text: "some good trials, but mixed or limited" },
  { level: "Weak", text: "little human evidence, or mostly traditional use" },
];

export const TAKING_LABEL = "You already take this";
export const TAKING_NOTE = "You told us you already take this — check the total dose with your doctor before adding more of it.";
export const OTHER_UNMATCHED =
  "We don’t have specific guidance for this in your report yet. It’s worth raising with your doctor or a nutritionist, who can look at it properly.";

export const SECTION = {
  score: { title: "Your overall health score", intro: "Built from your answers on nutrition, sleep, stress, activity, digestion and immunity. Higher is better — it’s a guide, not a medical test." },
  helps: { title: "What helps your concerns", intro: "Everyday foods and simple habits for exactly what you told us — the place to start." },
  supplements: {
    title: "Supplements people use",
    intro:
      "What's commonly taken for these concerns, and how strong the research is. General information, not a recommendation — check with your doctor before starting any supplement, especially if you take medicines.",
  },
  complete: { title: "COMPLETE+ for your concerns", intro: (n: number) => `${n} ingredients in one daily serve of COMPLETE+ match what you told us.` },
} as const;
