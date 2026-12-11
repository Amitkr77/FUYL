import { checkKnowledgeBase, type KnowledgeBase, type Question } from "@/engine";
import { markDraft, upsertEntity, type Reviews } from "./draft";
import { KnowledgeBaseSchema } from "./schema";

/**
 * Bring a knowledge-base draft up to date with the seed (see
 * scripts/kb-upgrade.ts). Pure: takes the draft and returns the upgraded draft,
 * a list of changes and any problems that would block publishing.
 */

/** Focus areas whose copy/tips are synced to the seed (evidence-based wording). */
export const SYNCED_AREAS = ["nutrients", "liver", "men", "gut", "bones", "fitness", "weight"];

/**
 * Questions the seed retired. Only these are removed — anything your team
 * added stays. (gut_freq was retired once and is back in the concern-based
 * assessment, so it is not listed.)
 */
export const RETIRED_QUESTIONS = [
  // Earlier clean-ups
  "dairy", "fish", "fruitveg", "staple", "protein", "energy_when", "sleep_habits", "antibiotics", "fried", "eatout", "sugar", "fortified", "state", "iodised",
  // Concern-based assessment (Dec 2026): check-in, deep dives, lifestyle, food grid and gap questions
  "checkin", "activity", "training", "sun", "screen", "caffeine", "work", "diet_week", "meals", "tea_meals", "nuts_seeds",
  "energy", "energy_signs", "sleep", "stress", "stress_impact", "gut", "gut_issues", "recovery", "focus", "focus_type", "skin", "ageing_signs",
  "heart_check", "men_check", "women_check", "weight_check", "sugar_check", "periods",
  // Health score first (Dec 2026): each pillar fact is asked once, in the health score, under its own key
  "sleep_hours_g", "stress_level_g", "exercise_g", "colds_g",
];

/** Stable comparison (key order doesn't matter). */
const canon = (v: unknown): string =>
  JSON.stringify(v, (_k, val) => (val && typeof val === "object" && !Array.isArray(val) ? Object.fromEntries(Object.entries(val).sort(([a], [b]) => a.localeCompare(b))) : val));

function changedFields(a: Question, b: Question): string[] {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].filter((k) => canon((a as unknown as Record<string, unknown>)[k]) !== canon((b as unknown as Record<string, unknown>)[k]));
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Questions and safety rules that still refer to a question. Food groups are
 * left out on purpose: the diet-estimate groups stay in the knowledge base
 * (unused) in case the food grid comes back.
 */
function usedBy(kb: KnowledgeBase, key: string): string[] {
  const pat = new RegExp(`"(answer|answered|number)":"${escapeRe(key)}"`);
  const json = (v: unknown) => JSON.stringify(v ?? null);
  return [
    ...kb.questions.filter((q) => q.key !== key && pat.test(json([q.showIf, ...(q.rows ?? []).flatMap((r) => [r.showIf, ...(r.variants ?? []).map((v) => v.when)])]))).map((q) => `question "${q.key}"`),
    ...kb.safetyRules.filter((r) => pat.test(json(r.when))).map((r) => `safety rule "${r.key}"`),
    ...kb.areas.filter((a) => pat.test(json(a.conditionalTips ?? []))).map((a) => `focus area "${a.key}" (tips)`),
  ];
}

export interface UpgradeResult {
  kb: KnowledgeBase;
  reviews: Reviews;
  changes: string[];
  /** Anything that would stop the draft from being published (or a retired question still in use). */
  problems: string[];
}

export function upgradeDraft(draft: KnowledgeBase, reviews: Reviews, seed: KnowledgeBase): UpgradeResult {
  let kb: KnowledgeBase = draft;
  let rev: Reviews = reviews;
  const changes: string[] = [];
  const problems: string[] = [];

  const step = (type: "question" | "area" | "ingredient" | "safety", value: unknown, originalKey: string | undefined, key: string, note: string) => {
    const r = upsertEntity(kb, type, value, originalKey);
    if (!r.ok) throw new Error(`${type} ${key}: ${r.error}${r.issues ? " — " + r.issues.map((i) => `${i.path}: ${i.message}`).join("; ") : ""}`);
    kb = r.kb;
    rev = markDraft(rev, type, key);
    changes.push(note);
  };

  // 1. Focus areas: new ones (questions score them), and corrected wording.
  for (const a of seed.areas) {
    if (!kb.areas.some((x) => x.key === a.key)) step("area", a, undefined, a.key, `+ focus area "${a.key}" (new)`);
  }
  for (const key of SYNCED_AREAS) {
    const fresh = seed.areas.find((a) => a.key === key);
    const cur = kb.areas.find((a) => a.key === key);
    if (!fresh || !cur) continue;
    // Leave conditionalTips out when the seed has none: an `undefined` value is saved as
    // null, which the schema rejects (and that blocked a publish).
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { conditionalTips: _old, ...rest } = cur;
    const next = { ...rest, copy: fresh.copy, tips: fresh.tips, ...(fresh.conditionalTips?.length ? { conditionalTips: fresh.conditionalTips } : {}) };
    if (canon(next) !== canon(cur)) step("area", next, key, key, `~ focus area "${key}": copy/tips (only what was answered)`);
  }

  // 2. Retire old questions — dependants first (a question can't go while another still refers to it).
  const retiring = RETIRED_QUESTIONS.filter((k) => kb.questions.some((q) => q.key === k) && !seed.questions.some((q) => q.key === k));
  const retired = new Set<string>();
  const retire = () => {
    for (let progress = true; progress; ) {
      progress = false;
      for (const key of retiring) {
        if (retired.has(key) || usedBy(kb, key).length) continue;
        kb = { ...kb, questions: kb.questions.filter((q) => q.key !== key) };
        retired.add(key);
        changes.push(`- question "${key}" (retired)`);
        progress = true;
      }
    }
  };
  retire();

  // 3. Shared questions → the seed version, then the new questions.
  //    Updated ones first (new questions' conditions refer to their new options).
  for (const q of seed.questions) {
    const cur = kb.questions.find((x) => x.key === q.key);
    if (!cur) continue;
    const diff = changedFields(cur, q);
    if (diff.length) step("question", q, q.key, q.key, `~ question "${q.key}": ${diff.join(", ")}`);
  }
  for (const q of seed.questions) {
    if (!kb.questions.some((x) => x.key === q.key)) step("question", q, undefined, q.key, `+ question "${q.key}" (new)`);
  }
  // Again: the old versions of shared questions may have referred to retired ones.
  retire();
  // Retired questions that couldn't go because something else (e.g. a question your team added) still uses them.
  for (const key of retiring) {
    if (!retired.has(key)) problems.push(`Could not retire question "${key}" — still used by: ${usedBy(kb, key).join(", ")}`);
  }

  // 4. Reference values for vitamins & minerals (added only where missing).
  for (const fresh of seed.ingredients.filter((i) => i.nutrient)) {
    const cur = kb.ingredients.find((i) => i.key === fresh.key);
    if (!cur || cur.nutrient) continue;
    step("ingredient", { ...cur, nutrient: fresh.nutrient }, cur.key, cur.key, `+ ingredient "${cur.key}": India/global reference values`);
  }

  // 5. New safety rules (existing ones are left as your team edited them).
  for (const r of seed.safetyRules) {
    if (!kb.safetyRules.some((x) => x.key === r.key)) step("safety", r, undefined, r.key, `+ safety rule "${r.key}" (new)`);
  }

  // 6. Concern library (sections 2–4 of the summary): synced to the seed.
  if (seed.concerns?.length && canon(kb.concerns ?? []) !== canon(seed.concerns)) {
    changes.push(kb.concerns?.length ? `~ concern library (${seed.concerns.length} concerns)` : `+ concern library: ${seed.concerns.length} concerns (foods, habits, supplements, COMPLETE+ ingredients)`);
    kb = { ...kb, concerns: seed.concerns };
  }

  // 7. Food groups for the diet estimate: synced to the seed.
  if (seed.foods?.length && canon(kb.foods ?? []) !== canon(seed.foods)) {
    changes.push(kb.foods?.length ? `~ food groups for the diet estimate (${seed.foods.length})` : `+ ${seed.foods.length} food groups for the diet estimate`);
    kb = { ...kb, foods: seed.foods };
  }

  // 8. Settings: wellness weights if missing; question cap raised to the seed's if lower.
  if (!kb.settings.wellness && seed.settings.wellness) {
    kb = { ...kb, settings: { ...kb.settings, wellness: seed.settings.wellness } };
    changes.push("+ settings: wellness score weights");
  }
  if (kb.settings.questionCap < seed.settings.questionCap) {
    changes.push(`~ settings: question cap ${kb.settings.questionCap} → ${seed.settings.questionCap}`);
    kb = { ...kb, settings: { ...kb.settings, questionCap: seed.settings.questionCap } };
  }

  // 9. Would it publish? (The same checks publishing runs.)
  const parsed = KnowledgeBaseSchema.safeParse(kb);
  if (!parsed.success) problems.push(...parsed.error.issues.slice(0, 10).map((i) => `Invalid data at ${i.path.join(".")}: ${i.message}`));
  problems.push(...checkKnowledgeBase(kb).filter((i) => i.severity === "error").map((i) => `Check error: ${i.message}`));

  return { kb, reviews: rev, changes, problems };
}
