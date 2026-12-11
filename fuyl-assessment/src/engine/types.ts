/**
 * Assessment engine — shared types.
 *
 * The engine is a set of PURE functions over a KnowledgeBase and the user's
 * answers. No I/O, no randomness, no clock: the same KB + answers always
 * produce the same next question and the same result. That makes it fully
 * unit-testable and lets every result be traced back to reviewed KB entries.
 */

export type BlockKey = "about" | "lifestyle" | "feel" | "safety";

/** Concern-based assessment: basics, then the health-score pillars, then the priorities, then safety. */
export const BLOCK_ORDER: BlockKey[] = ["about", "lifestyle", "feel", "safety"];

/** Order used by knowledge bases from before the concern library (lifestyle came before the deep dives). */
export const LEGACY_BLOCK_ORDER: BlockKey[] = ["about", "lifestyle", "feel", "safety"];

/** Block order for this knowledge base: older versions (no concern library) keep their original order. */
export function blockOrder(kb: { concerns?: unknown[] }): BlockKey[] {
  return kb.concerns?.length ? BLOCK_ORDER : LEGACY_BLOCK_ORDER;
}

// ─── Conditions (admin-editable, JSON-serialisable) ─────────────────────────

export type Condition =
  | { all: Condition[] }
  | { any: Condition[] }
  | { not: Condition }
  /** True if the question has an answer containing ANY of these option values. */
  | { answer: string; in: string[] }
  /** True if the question is answered and contains NONE of these values. */
  | { answer: string; notIn: string[] }
  /** True if the question has been answered (not skipped / not hidden). */
  | { answered: string }
  /** Numeric comparison on a `number` question. All given bounds must hold. */
  | { number: string; gte?: number; gt?: number; lte?: number; lt?: number }
  /** Running focus-area score comparison. */
  | { score: string; gte: number }
  /** True if any answer so far has raised this flag. */
  | { flag: string }
  /**
   * True if the 4-row food check points to a likely gap in ANY of these
   * nutrients (ingredient keys, e.g. "vitamin-d3"). Only when gap-driven
   * questions are switched on in settings; otherwise always false.
   */
  | { gap: string[] };

// ─── Knowledge base ─────────────────────────────────────────────────────────

export interface Effect {
  /** Focus-area key, e.g. "energy". */
  area: string;
  weight: number;
}

export interface Option {
  value: string;
  label: string;
  /** Short explainer shown behind an ⓘ on the option tile. */
  info?: string;
  /** Phrase used in the profile summary. `null` = leave this answer out of the summary. */
  summary?: string | null;
  /** Personal reason shown under a focus area ("You said you hit an afternoon slump"). */
  reason?: string;
  effects?: Effect[];
  flags?: string[];
  /** Selecting this clears every other selection (e.g. "None of these"). */
  exclusive?: boolean;
  /** Short "Did you know?" line shown right after this answer (reviewed, claim-safe). */
  insight?: string;
  /** Frequency options (grid questions): typical servings per day this answer stands for. */
  perDay?: number;
}

/** One row of a grid question ("Dal, beans…" × how often). */
export interface GridRow {
  key: string;
  label: string;
  helper?: string;
  /** Row shown only when this holds (e.g. eggs only for non-vegetarians). */
  showIf?: Condition;
  /** Effects per chosen option value. */
  effects?: Record<string, Effect[]>;
  /** Personal reason per chosen option value. */
  reasons?: Record<string, string>;
  /** Noun phrase for the summary, e.g. "dal or beans". */
  summary?: string;
  /** Heading shown above this row, starting a new group (e.g. "Base of your plate"). */
  section?: string;
  /** One line under the group heading. */
  sectionHelper?: string;
  /**
   * Regional wording: the first variant whose condition holds replaces the
   * label (and helper) — e.g. "Sambar, rasam or sundal" in South India. The
   * answer scale, scoring and diet estimate stay the same.
   */
  variants?: { when: Condition; label: string; helper?: string }[];
}

/** For `number` questions: effects/flags keyed by value range (inclusive bounds). */
export interface NumberBand {
  min?: number;
  max?: number;
  summary?: string | null;
  reason?: string;
  effects?: Effect[];
  flags?: string[];
}

export type QuestionType = "single" | "multi" | "number" | "text" | "grid";

export interface Question {
  /**
   * Questions with the same screen name are asked together on one card (e.g.
   * country + state). A later question whose condition depends on an earlier
   * one on the same card appears as soon as that answer is picked.
   */
  screen?: string;
  key: string;
  block: BlockKey;
  /** Order within the block. */
  order: number;
  type: QuestionType;
  /** Supports {name} templating. */
  prompt: string;
  /** "Why we ask" copy — shown on every card, so say what the answer is used for in the report. */
  why?: string;
  /** Where the question belongs, shown above it (e.g. "Your priority · Gut health", "Health score · Sleep"). */
  tag?: string;
  /** multi only: a note shown once more than `over` options are picked (e.g. "this makes the assessment longer"). */
  manyNote?: { over: number; text: string };
  helper?: string;
  placeholder?: string;
  options?: Option[];
  /** grid only: the rows; `options` is the shared answer scale (e.g. how often). */
  rows?: GridRow[];
  /** single only: "select" shows a searchable dropdown instead of tiles (long lists like country/state). */
  display?: "tiles" | "select";
  /** multi only: maximum selections (leave empty to allow any number). */
  maxSelect?: number;
  /**
   * multi only: how many of the strongest picks count toward an area's maximum
   * score. Lets people pick as many options as they like without shrinking
   * everyone's match %. Defaults to maxSelect, else all options.
   */
  scoreTop?: number;
  /** number only */
  min?: number;
  max?: number;
  unit?: string;
  bands?: NumberBand[];
  /** text only */
  maxLength?: number;
  /**
   * text only: map the person's own words to areas. The first entries whose
   * words appear in the answer apply; an entry with no words is the fallback
   * when nothing matched (e.g. a free-text goal → the closest focus area).
   */
  keywordEffects?: { words: string[]; effects: Effect[] }[];
  showIf?: Condition;
  /**
   * Follow-up questions count toward the question cap and are dropped once it
   * is reached. Core questions (basics, gates, safety) are always asked.
   */
  tier: "core" | "followup";
  /** Profile-summary line, e.g. "You usually sleep {answer}." Omit to exclude. */
  summaryTemplate?: string;
  /** Marks the "top priorities" question — its picks are guaranteed a place in the result. */
  isPriorityQuestion?: boolean;
  /** Marks the name question — its text answer personalises copy. */
  isNameQuestion?: boolean;
}

export interface AreaIngredient {
  /** Ingredient key (see Ingredient.key). */
  key: string;
  weight: number;
  /** Claim-safe, reviewed line: why this ingredient is relevant to the area. */
  why: string;
}

export interface FocusArea {
  key: string;
  name: string;
  /** Short, claim-safe description shown on the result card. */
  copy: string;
  ingredients: AreaIngredient[];
  tips: string[];
  /** Tips shown (before the general ones) only when their condition holds — e.g. the alcohol tip only for people who drink weekly. */
  conditionalTips?: { text: string; when: Condition }[];
  order: number;
}

export interface Ingredient {
  key: string;
  name: string;
  /** Blend it belongs to, e.g. "Adaptogen & Cognitive Blend". */
  blend?: string;
  /** Dose for this ingredient (vitamins/minerals) e.g. "2.2 mcg". */
  dose?: string;
  /** Blend total for botanicals, e.g. "400 mg". */
  blendDose?: string;
  /** % of daily RDA per serve, e.g. 100. */
  rda?: number;
  category?: string;
  image?: string;
  description?: string;
  /** Vitamins & minerals: amount per serve and daily reference values (India + global) for the comparison. */
  nutrient?: NutrientRef;
}

/** Daily reference intake for adults, by sex. */
export interface SexValues {
  male: number;
  female: number;
}

/** Adult age groups for daily reference values. */
export type AgeGroup = "19-30" | "31-50" | "51-70" | "71+";

/** Values for age groups that differ from the base (31–50) values. */
export type AgeOverrides = Partial<Record<AgeGroup, { india?: SexValues; global?: SexValues }>>;

export interface NutrientRef {
  /** Amount per serve, in `unit` (matches the label dose). */
  amount: number;
  unit: string;
  /** India: ICMR-NIN 2020 RDA/AI for adults (sedentary). */
  india: SexValues;
  /** Global: US National Institutes of Health RDA/AI for adults (31–50). */
  global: SexValues;
  /** Where another adult age group needs a different amount. */
  byAge?: AgeOverrides;
  /**
   * Tolerable upper intake level for adults (US NIH): the most per day that is
   * unlikely to cause harm. `from: "supplements"` = the limit applies to
   * supplements/fortified forms only. `null` = no limit set, because no harm
   * has been seen at high intakes.
   */
  upper?: { amount: number; from: "total" | "supplements" } | null;
  /** Everyday foods that provide it (filtered by the person's diet on the report). */
  sources?: NutrientFood[];
}

/** A food that provides a nutrient, tagged so the report can match the person's diet. */
export interface NutrientFood {
  food: string;
  type: "plant" | "dairy" | "egg" | "meat";
}

export type SafetyLevel = "info" | "caution" | "consult" | "stop";

export const SAFETY_RANK: Record<SafetyLevel | "none", number> = {
  none: 0,
  info: 1,
  caution: 2,
  consult: 3,
  stop: 4,
};

export interface SafetyRule {
  key: string;
  level: SafetyLevel;
  when: Condition;
  title: string;
  message: string;
  ingredientKeys: string[];
}

export interface EngineSettings {
  /** Max number of answered questions before follow-ups stop being asked. */
  questionCap: number;
  /** How many focus areas to show on the result. */
  topAreas: number;
  /** Max ingredients listed per focus area. */
  ingredientsPerArea: number;
  /** Fraction-of-max thresholds for High / Moderate (anything > 0 below that is Mild). */
  bands: { high: number; moderate: number };
  /** Wellness score: weight of each pillar in the overall 0–100 score. */
  wellness?: { weights: Record<string, number> };
  /** Gap-driven questions: questions with a `gap` condition show when the food check points to that gap. Off by default. */
  gapQuestions?: boolean;
  /** The "Your gaps & how COMPLETE+ fills them" section in reports. On unless set to false. */
  showGaps?: boolean;
}

/**
 * Where a nutrient in the diet estimate comes from: a grid row (servings/day
 * from the chosen frequency), a single/multi option (taken daily if chosen),
 * or always (a baseline everyone eats, e.g. everyday cereals).
 */
export interface FoodSource {
  key: string;
  name: string;
  from: { question?: string; row?: string; option?: string; always?: number };
  /** Counts only when this holds (e.g. the rice-based version of the grains row in South India). */
  when?: Condition;
  /** Nutrient amounts per serving, in the same units as the nutrient reference (mg / mcg / IU). */
  nutrients: Record<string, number>;
}

// ─── Concern library (report sections 2–4) ──────────────────────────────────

export type Evidence = "strong" | "moderate" | "weak";

export interface ConcernSupplement {
  name: string;
  evidence: Evidence;
  /** One honest line: what it's used for, what the evidence says, any catch. */
  note: string;
}

/**
 * A food tip, optionally with diet versions. A version set to null drops the
 * tip for that diet. Diets fall back to the nearest version written:
 * eggetarian → noMeat; vegetarian → noEgg, noMeat; jain → noRoots, noEgg,
 * noMeat; vegan → noDairy, noEgg, noMeat.
 */
export type DietFood =
  | string
  | {
      text: string;
      /** No meat, fish or seafood (eggetarian, and every diet below). */
      noMeat?: string | null;
      /** Also no eggs (vegetarian, jain, vegan). */
      noEgg?: string | null;
      /** Also no dairy (vegan). */
      noDairy?: string | null;
      /** Jain: no onion, garlic or root vegetables. */
      noRoots?: string | null;
    };

export interface Concern {
  key: string;
  area: string;
  /** Option label in the assessment ("Not going regularly"). */
  label: string;
  /** How the report names it ("Regular digestion"). */
  title: string;
  /** Section 2 — everyday foods that help (with diet versions where a tip names meat, eggs, dairy or roots). */
  foods: DietFood[];
  /** Section 2 — simple habits. */
  habits: string[];
  /** Section 3 — commonly used supplements. */
  supplements: ConcernSupplement[];
  /** Section 4 — COMPLETE+ ingredient keys, from this area's ingredient list, strongest first (their "why" comes from the area). */
  ingredients: string[];
  /** When to see a doctor instead of (or as well as) self-care. */
  doctorNote?: string;
  /** A follow-up question ("When does it happen?") whose answer makes the advice more specific. */
  detail?: ConcernDetail;
}

/** Follow-up for one concern: each answer adds its own foods/habits and can move supplements to the top. */
export interface ConcernDetail {
  prompt: string;
  options: ConcernDetailOption[];
}
export interface ConcernDetailOption {
  value: string;
  label: string;
  /** How the report says it ("mostly after meals"). */
  summary: string;
  /** Shown before the concern's own foods. */
  foods?: DietFood[];
  /** Shown before the concern's own habits. */
  habits?: string[];
  /** Names from the concern's supplement list to show first. */
  supplements?: string[];
}

/** A concern the person picked, with everything the summary report shows for it. */
export interface ResultConcern {
  key: string;
  area: string;
  areaName: string;
  title: string;
  label: string;
  foods: string[];
  habits: string[];
  /** `taking`: the person said they already take this (from the supplements question). */
  supplements: (ConcernSupplement & { taking?: boolean })[];
  /** Matched by AI from what the person typed under "Something else" (not from a concern question). */
  fromOther?: boolean;
  /** The follow-up answer, as the report says it ("mostly after meals"). */
  detail?: string;
  /** COMPLETE+ ingredients for this concern, with the area's claim-safe "why". */
  ingredients: { key: string; name: string; dose?: string; blend?: string; blendDose?: string; image?: string; why: string }[];
  doctorNote?: string;
}

export interface KnowledgeBase {
  version: number;
  settings: EngineSettings;
  questions: Question[];
  areas: FocusArea[];
  ingredients: Ingredient[];
  safetyRules: SafetyRule[];
  /** Food groups for the "estimated from your diet" nutrient intake (draft — nutritionist review). */
  foods?: FoodSource[];
  /** Specific concerns per focus area, with what the report says about each (draft — nutritionist review). */
  concerns?: Concern[];
}

// ─── Answers & state ────────────────────────────────────────────────────────

export interface Answer {
  values?: string[]; // single / multi
  number?: number; // number
  text?: string; // text
  grid?: Record<string, string>; // grid: row key → option value
}

export type Answers = Record<string, Answer>;

export interface EvalContext {
  answers: Answers;
  scores: Record<string, number>;
  flags: Set<string>;
  /** Likely nutrient gaps from the food check (only when gap-driven questions are on). */
  gaps?: Set<string>;
}

// ─── Engine outputs ─────────────────────────────────────────────────────────

export interface RenderedQuestion extends Omit<Question, "prompt" | "why" | "bands"> {
  prompt: string;
  why?: string;
}

export type NextStep =
  /** `remaining`: visible questions still to come after this one (an estimate — branches can open). */
  | { kind: "question"; question: RenderedQuestion; progress: number; answeredCount: number; remaining: number }
  | { kind: "stopped"; rule: Pick<SafetyRule, "key" | "title" | "message"> }
  | { kind: "complete" };

export interface SummaryLine {
  block: BlockKey;
  questionKey: string;
  text: string;
}

export type AreaLevel = "high" | "moderate" | "mild";

/** One ingredient that supports several of the person's focus areas at once. */
export interface CommonIngredient {
  key: string;
  name: string;
  dose?: string;
  image?: string;
  /** Names of the focus areas it supports, in report order. */
  areas: string[];
}

export interface ResultIngredient extends Ingredient {
  why: string;
  /** Set when this ingredient was already listed under a higher-ranked area (its name). */
  sharedWith?: string;
}

export interface ResultArea {
  key: string;
  name: string;
  copy: string;
  level: AreaLevel;
  /** 0–100, share of the maximum reachable score. */
  match: number;
  reasons: string[];
  /** Keys of the questions whose answers raised this area (traceability: "Why am I seeing this?"). */
  evidence?: string[];
  ingredients: ResultIngredient[];
  tips: string[];
  isPriority: boolean;
}

/** An area outside the chosen focus areas that the person's answers mentioned — reported, not explored. */
export interface NotedArea {
  key: string;
  name: string;
  reasons: string[];
  evidence: string[];
}

/** One wellness pillar that was assessed, with the questions it was scored from. */
export interface WellnessPillar {
  key: string;
  name: string;
  score: number;
  evidence?: string[];
}

export interface SafetyNote {
  key: string;
  level: SafetyLevel;
  title: string;
  message: string;
  ingredients: string[];
}

/** One vitamin/mineral row of the India-vs-global comparison, for this user's sex. */
export interface NutrientRow {
  key: string;
  name: string;
  amount: number;
  unit: string;
  india: number;
  indiaPct: number;
  global: number;
  globalPct: number;
  /** Both sexes' requirements, for the Women / Men / Both switch on the report. */
  ref?: { india: SexValues; global: SexValues; byAge?: AgeOverrides };
  kind?: "vitamin" | "mineral";
  /** Estimated daily intake from the person's diet (same unit), when it can be estimated. */
  diet?: number;
  /** Safe upper limit (see NutrientRef.upper). */
  upper?: { amount: number; from: "total" | "supplements" } | null;
  /** Foods that provide it, matching the person's diet. */
  sources?: string[];
}

/** One nutrient gap: what meals give, what one serve adds, and why (from the person's answers). */
export interface NutrientGap {
  key: string;
  name: string;
  /** % of the daily need from meals (estimated, rounded to 5). */
  dietPct: number;
  /** % of the daily need one serve adds (rounded to 5). */
  servePct: number;
  totalPct: number;
  /** Meals + one serve reach the daily need (status "covered"). */
  filled: boolean;
  /** covered: 100%+ · almost: 90–99% · partly: under 90% (same cut-offs everywhere in the report). */
  status: CoverStatus;
  reasons: string[];
  /** Food tip for what one serve leaves uncovered. */
  tip?: string;
}

export type CoverStatus = "covered" | "almost" | "partly";

/** Something COMPLETE+ doesn't provide, with a food tip. */
export interface NotCovered {
  key: string;
  name: string;
  text: string;
  tip: string;
  /** The person's answers suggest they're low on it. */
  low?: boolean;
}

export interface GapReport {
  primary: "india" | "global";
  items: NutrientGap[];
  notCovered: NotCovered[];
}

/** Match for every focus area (for the profile chart), not just the ones shown. */
export interface ProfileArea {
  key: string;
  name: string;
  /** 0–100 */
  match: number;
  shown: boolean;
  isPriority: boolean;
}

/** One blend of the formula, with how many of its ingredients support this person's focus areas. */
export interface BlendSummary {
  name: string;
  /** As printed on the label, e.g. "2,600 mg" or "2 billion CFU". */
  dose: string;
  /** Milligrams when the dose is in mg (for the bar), else undefined. */
  mg?: number;
  total: number;
  forYou: number;
  forYouNames: string[];
}

export interface Finding {
  kind: "focus" | "safety" | "nutrition" | "ingredients" | "wellness" | "diet" | "body" | "noted" | "unassessed";
  text: string;
}

export interface AssessmentResult {
  kbVersion: number;
  name?: string;
  /** Summary of findings shown first on the report (absent on reports created before it existed). */
  findings?: { headline: string; points: Finding[] };
  /** Vitamin & mineral comparison: per serve vs daily needs in India and globally. */
  nutrients?: {
    basis: "male" | "female" | "adult";
    /** The person's age group (rows' india/global values are for this group). */
    ageGroup?: AgeGroup;
    rows: NutrientRow[];
    /** Which guideline leads (India for people in India, else global). */
    primary?: "india" | "global";
    /** True when the diet questions were answered, so rows carry a diet estimate. */
    dietEstimated?: boolean;
  };
  /** Nutrient gaps from the diet estimate and how one serve fills them (absent on older reports). */
  gaps?: GapReport;
  /** BMI from height and weight (when both were answered). */
  body?: {
    heightCm: number;
    weightKg: number;
    bmi: number;
    category: "underweight" | "healthy" | "overweight" | "obese";
    label: string;
    /** asian = WHO Asia-Pacific cut-offs (Asian adults); who = WHO international. */
    standard: "asian" | "who";
    /** Who the Asian cut-offs are for, in the person's terms. */
    population?: "Indian adults" | "Asian adults";
    /** 65 or older: a slightly higher BMI is often fine (shown as a note). */
    olderAdult?: boolean;
    /** Healthy weight range for this height, kg. */
    healthyRange: [number, number];
    /** Short advice for where the BMI sits, adjusted for the protein and exercise answers. */
    advice?: string[];
  };
  /** Overall wellness score (higher = doing better) and its pillars. */
  /**
   * Overall wellness, from the assessed pillars only. Pillars with no answers
   * behind them are listed in notAssessed instead of being scored.
   */
  wellness?: { score: number; label: string; pillars: WellnessPillar[]; notAssessed?: { key: string; name: string; mentioned?: boolean }[] };
  /**
   * What the person typed under "Something else", and whether it matched a
   * concern in the library (those concerns are in `concerns`, marked fromOther).
   */
  otherGoal?: { text: string; matched: boolean };
  /** Areas outside the focus areas that answers mentioned (e.g. check-in ticks). */
  alsoNoted?: NotedArea[];
  /** The specific concerns picked for each priority, for report sections 2–4 (absent on older reports). */
  concerns?: ResultConcern[];
  /** Ingredients that support two or more of the focus areas (absent on older reports). */
  commonIngredients?: CommonIngredient[];
  /** Every focus area's match, for the profile chart. */
  profile?: ProfileArea[];
  /** The formula by blend, with the ingredients matched to this person. */
  blends?: BlendSummary[];
  summary: SummaryLine[];
  areas: ResultArea[];
  safety: { level: SafetyLevel | "none"; notes: SafetyNote[] };
  /** False when a stop rule fired — no product CTA. */
  showProduct: boolean;
  coverage: { areaCount: number; ingredientCount: number };
}
