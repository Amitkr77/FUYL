import { showsOverallScore } from "./findings";
import type { AssessmentResult, DietFood, Evidence, ResultConcern } from "./types";

/**
 * Shared pieces of the concern-based summary (web page, PDF and email), so the
 * three always say the same thing.
 */

/** Reports from the concern-based assessment use the four-section summary, PDF and email. */
export function isConcernReport(result: AssessmentResult): boolean {
  return Boolean(result.concerns?.length || result.otherGoal);
}

/**
 * The line under the report heading: short and encouraging, built from the
 * health score (not a list of the concerns picked).
 */
export function concernHeadline(result: AssessmentResult): string {
  const n = result.name ? `${result.name}, ` : "";
  const s = showsOverallScore(result.wellness) ? result.wellness!.score : undefined;
  let line: string;
  if (s === undefined) line = `${n}your plan is ready — small daily swaps, real results.`;
  else if (s >= 85) line = `${n}you're in great shape — here's how to stay there.`;
  else if (s >= 60) line = `${n}a few smart swaps could take you from ${s} to ${Math.min(95, Math.ceil((s + 8) / 5) * 5)}+.`;
  else line = `${n}your body's asking for a little care — let's start with the easy wins.`;
  return line.charAt(0).toUpperCase() + line.slice(1);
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

/** Food and habit tips per concern (the follow-up's come first): 3 when it's alone in its block, 2 when it shares it — so blocks stay short. */
const tipsPerConcern = (concernsInBlock: number) => (concernsInBlock > 1 ? 2 : 3);

/** Supplements shown per concern: the first two, plus a third only if it has strong evidence. */
export function topSupplements<T extends { evidence: Evidence }>(list: T[]): T[] {
  return list.filter((sp, i) => i < 2 || (i === 2 && sp.evidence === "strong"));
}

/** A tip in a priority block; `for` names the concerns it's for when it isn't for all of them. */
export interface GroupTip {
  text: string;
  for?: string[];
}
export type GroupSupplement = ResultConcern["supplements"][number] & { for?: string[] };

/** One priority area in sections 2–4: its concerns, with their tips merged (shared ones once, first). */
export interface ConcernGroup {
  area: string;
  areaName: string;
  /** Every concern in it was matched from "Something else". */
  fromOther: boolean;
  concerns: ResultConcern[];
  foods: GroupTip[];
  habits: GroupTip[];
  supplements: GroupSupplement[];
  doctorNotes: string[];
}

const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function mergeTips(concerns: ResultConcern[], pick: (c: ResultConcern) => string[]): GroupTip[] {
  const byText = new Map<string, { text: string; for: string[] }>();
  for (const c of concerns)
    for (const t of pick(c)) {
      const k = norm(t);
      const cur = byText.get(k);
      if (cur) {
        if (!cur.for.includes(c.title)) cur.for.push(c.title);
      } else byText.set(k, { text: t, for: [c.title] });
    }
  const all = [...byText.values()];
  if (concerns.length < 2) return all.map((t) => ({ text: t.text }));
  // Shared by every concern → no label, listed first; the rest say which concern they're for.
  const shared = all.filter((t) => t.for.length === concerns.length).map((t) => ({ text: t.text }));
  return [...shared, ...all.filter((t) => t.for.length < concerns.length)];
}

/** A block's tips for display: the shared ones, then each concern's own (label = its concern titles). */
export function splitTips(items: GroupTip[]): { shared: string[]; byConcern: { label: string; tips: string[] }[] } {
  const byConcern = new Map<string, string[]>();
  for (const t of items) if (t.for) byConcern.set(t.for.join(" & "), [...(byConcern.get(t.for.join(" & ")) ?? []), t.text]);
  return { shared: items.filter((t) => !t.for).map((t) => t.text), byConcern: [...byConcern].map(([label, tips]) => ({ label, tips })) };
}

/** Sections 2–4 grouped by priority area (one block per area), in report order. */
export function concernGroups(concerns: ResultConcern[]): ConcernGroup[] {
  const order: string[] = [];
  const byArea = new Map<string, ResultConcern[]>();
  for (const c of concerns) {
    if (!byArea.has(c.area)) (order.push(c.area), byArea.set(c.area, []));
    byArea.get(c.area)!.push(c);
  }
  return order.map((area) => {
    const cs = byArea.get(area)!;
    const sups = new Map<string, GroupSupplement & { for: string[] }>();
    for (const c of cs)
      for (const sp of topSupplements(c.supplements)) {
        const cur = sups.get(sp.name);
        if (cur) cur.for.push(c.title);
        else sups.set(sp.name, { ...sp, for: [c.title] });
      }
    return {
      area,
      areaName: cs[0].areaName,
      fromOther: cs.every((c) => c.fromOther),
      concerns: cs,
      foods: mergeTips(cs, (c) => c.foods.slice(0, tipsPerConcern(cs.length))),
      habits: mergeTips(cs, (c) => c.habits.slice(0, tipsPerConcern(cs.length))),
      supplements: [...sups.values()].map((sp) => (cs.length < 2 || sp.for.length === cs.length ? (({ for: _f, ...rest }) => rest)(sp) : sp)),
      doctorNotes: [...new Set(cs.map((c) => c.doctorNote).filter((t): t is string => Boolean(t)))],
    };
  });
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
  helps: { title: "Foods & habits that help", intro: "Everyday foods and simple habits for each of your priorities — the place to start." },
  supplements: {
    title: "Common supplements",
    intro:
      "The one or two most commonly taken for each concern, and how strong the research is. General information, not a recommendation — check with your doctor before starting any supplement, especially if you take medicines.",
  },
  complete: { title: "COMPLETE+ for your priorities", intro: (n: number) => `${n} ingredients in one daily serve of COMPLETE+ match what you told us — here's which one does what.` },
} as const;
