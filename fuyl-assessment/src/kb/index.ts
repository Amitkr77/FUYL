import { concerns as CONCERNS } from "./concerns";
import type { EngineSettings, KnowledgeBase } from "@/engine";
import { AREAS } from "./areas";
import { FOODS } from "./foods";
import { INGREDIENTS } from "./ingredients";
import { QUESTIONS } from "./questions";
import { SAFETY_RULES } from "./safety";

export const DEFAULT_SETTINGS: EngineSettings = {
  // Follow-ups stop once this many questions are answered; core questions
  // (basics, gates, safety) are always asked.
  questionCap: 40,
  topAreas: 3,
  ingredientsPerArea: 5,
  bands: { high: 0.5, moderate: 0.25 },
  // Overall wellness score: how much each pillar counts (they're normalised, so only the ratios matter).
  wellness: { weights: { nutrition: 25, sleep: 20, mind: 20, activity: 15, digestion: 10, immunity: 10 } },
};

/**
 * The drafted knowledge base (version 1). Seeded into the database as the
 * first draft; after that, the admin is the source of truth.
 */
export function seedKnowledgeBase(): KnowledgeBase {
  return {
    version: 1,
    settings: DEFAULT_SETTINGS,
    questions: QUESTIONS,
    areas: AREAS,
    ingredients: INGREDIENTS,
    safetyRules: SAFETY_RULES,
    foods: FOODS,
    concerns: CONCERNS,
  };
}

/**
 * TEMPORARY fallback (until a version with reference values is reviewed and
 * published): fill in the built-in India/global daily reference values for any
 * vitamin or mineral the knowledge base doesn't have them for. Values set in
 * the admin always win — this only fills gaps.
 */
const BUILT_IN_REFS = new Map(INGREDIENTS.filter((i) => i.nutrient).map((i) => [i.key, i.nutrient!]));

export function withReferenceDefaults(kb: KnowledgeBase): KnowledgeBase {
  const fill = (i: KnowledgeBase["ingredients"][number]) => {
    const built = BUILT_IN_REFS.get(i.key);
    if (!built) return i;
    if (!i.nutrient) return { ...i, nutrient: built };
    // Age-group values, upper limits and food sources: filled in when the knowledge base doesn't have them yet.
    const n = i.nutrient;
    const missing = (!n.byAge && built.byAge) || (n.upper === undefined && built.upper !== undefined) || (!n.sources && built.sources);
    if (!missing) return i;
    return {
      ...i,
      nutrient: {
        ...n,
        ...(!n.byAge && built.byAge ? { byAge: built.byAge } : {}),
        ...(n.upper === undefined && built.upper !== undefined ? { upper: built.upper } : {}),
        ...(!n.sources && built.sources ? { sources: built.sources } : {}),
      },
    };
  };
  if (kb.ingredients.every((i) => fill(i) === i)) return kb;
  return { ...kb, ingredients: kb.ingredients.map(fill) };
}

export { AREAS, FOODS, INGREDIENTS, QUESTIONS, SAFETY_RULES };
