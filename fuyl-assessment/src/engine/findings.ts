import { buildHealthScore, hasHealthFacts } from "./healthScore";
import { evaluate } from "./conditions";
import { ageGroupOf, refForAge } from "./ages";
import { buildContext, maxScores } from "./scoring";
import type { Answers, AssessmentResult, BlendSummary, Finding, GapReport, KnowledgeBase, NutrientRow, ResultArea, WellnessPillar } from "./types";

const MINERALS = new Set(["magnesium", "zinc", "iron", "selenium", "iodine", "manganese", "calcium", "copper", "chromium", "potassium"]);

/**
 * Report extras: the India-vs-global vitamin & mineral comparison and the
 * "summary of findings" shown first. Pure and deterministic, like the rest of
 * the engine — every sentence is assembled from reviewed KB text and numbers.
 */


/** The sex the comparison is based on: the answer to the `sex` question, else adult (higher of the two values). */
export function nutrientBasis(answers: Answers): "male" | "female" | "adult" {
  const v = answers.sex?.values?.[0];
  return v === "female" ? "female" : v === "male" ? "male" : "adult";
}

const pct = (amount: number, need: number) => (need > 0 ? Math.round((amount / need) * 100) : 0);

/** India's guidelines lead for people in India (or who didn't say); global ones for everyone else. */
export function primaryGuideline(answers: Answers): "india" | "global" {
  const c = answers.country?.values?.[0];
  return !c || c === "in" ? "india" : "global";
}

/**
 * Rough daily intake of each nutrient from the person's diet: servings a day
 * (from the "typical week" grid and fortified-food answers, plus everyday
 * cereals) × nutrients per serving. Undefined until the diet grid is answered.
 */
export function estimateIntake(kb: KnowledgeBase, answers: Answers, opts: { gridOnly?: boolean } = {}): Record<string, number> | undefined {
  // gridOnly: just the food-check grid (and everyday foods) — the "first guess" that picks gap questions,
  // so answering a gap question can never hide the question itself.
  const foods = (kb.foods ?? []).filter((f) => !opts.gridOnly || f.from.row !== undefined || f.from.always !== undefined);
  const gridQs = new Set(foods.map((f) => f.from.row && f.from.question).filter(Boolean) as string[]);
  if (!foods.length || [...gridQs].some((k) => !answers[k]?.grid)) return undefined;
  const total: Record<string, number> = {};
  const ctx = { answers, scores: {}, flags: new Set<string>() };
  for (const f of foods) {
    if (f.when && !evaluate(f.when, ctx)) continue;
    let perDay = 0;
    if (f.from.always !== undefined) perDay = f.from.always;
    else if (f.from.question) {
      const q = kb.questions.find((x) => x.key === f.from.question);
      const a = answers[f.from.question];
      if (q && a) {
        if (f.from.row) perDay = q.options?.find((o) => o.value === a.grid?.[f.from.row!])?.perDay ?? 0;
        else if (f.from.option) perDay = a.values?.includes(f.from.option) ? 1 : 0;
        else perDay = q.options?.find((o) => a.values?.includes(o.value))?.perDay ?? 0;
      }
    }
    if (perDay <= 0) continue;
    for (const [k, v] of Object.entries(f.nutrients)) total[k] = (total[k] ?? 0) + v * perDay;
  }
  return total;
}

/** Below this % of the daily need from the food check, a nutrient is a likely gap (picks gap-driven questions). */
export const LIKELY_GAP_PCT = 50;

/**
 * Nutrients the 4-row food check suggests are low — the first guess that
 * gap-driven questions follow. Undefined when the setting is off or the food
 * check isn't answered yet.
 */
export function likelyGaps(kb: KnowledgeBase, answers: Answers): Set<string> | undefined {
  if (!kb.settings.gapQuestions) return undefined;
  const intake = estimateIntake(kb, answers, { gridOnly: true });
  if (!intake) return undefined;
  const estimable = new Set((kb.foods ?? []).flatMap((f) => Object.keys(f.nutrients)));
  const basis = nutrientBasis(answers);
  const ageGroup = ageGroupOf(answers.age?.number);
  const guideline = primaryGuideline(answers);
  const pick = (v: { male: number; female: number }) => (basis === "adult" ? Math.max(v.male, v.female) : v[basis]);
  const out = new Set<string>();
  for (const i of kb.ingredients) {
    if (!i.nutrient || !estimable.has(i.key)) continue;
    const need = pick(refForAge(i.nutrient, ageGroup)[guideline]);
    if (need > 0 && ((intake[i.key] ?? 0) / need) * 100 < LIKELY_GAP_PCT) out.add(i.key);
  }
  return out;
}

export function buildNutrients(kb: KnowledgeBase, answers: Answers): AssessmentResult["nutrients"] {
  const basis = nutrientBasis(answers);
  const intake = estimateIntake(kb, answers);
  const estimable = new Set((kb.foods ?? []).flatMap((f) => Object.keys(f.nutrients)));
  const ageGroup = ageGroupOf(answers.age?.number);
  // Food sources that match how the person eats.
  const diet = answers.diet?.values?.[0];
  const excluded = new Set<string>(diet === "vegan" ? ["dairy", "egg", "meat"] : diet === "veg" ? ["egg", "meat"] : diet === "eggetarian" ? ["meat"] : []);
  const pick = (v: { male: number; female: number }) => (basis === "adult" ? Math.max(v.male, v.female) : v[basis]);
  const rows: NutrientRow[] = kb.ingredients
    .filter((i) => i.nutrient)
    .map((i) => {
      const n = i.nutrient!;
      const forAge = refForAge(n, ageGroup);
      const india = pick(forAge.india);
      const global = pick(forAge.global);
      return {
        key: i.key,
        name: i.name,
        amount: n.amount,
        unit: n.unit,
        india,
        indiaPct: pct(n.amount, india),
        global,
        globalPct: pct(n.amount, global),
        ref: { india: n.india, global: n.global, ...(n.byAge ? { byAge: n.byAge } : {}) },
        kind: MINERALS.has(i.key) ? ("mineral" as const) : ("vitamin" as const),
        ...(intake && estimable.has(i.key) ? { diet: Math.round((intake[i.key] ?? 0) * 10) / 10 } : {}),
        ...(n.upper !== undefined ? { upper: n.upper } : {}),
        ...(n.sources ? { sources: n.sources.filter((s) => !excluded.has(s.type)).map((s) => s.food).slice(0, 5) } : {}),
      };
    });
  return rows.length ? { basis, ageGroup, rows, primary: primaryGuideline(answers), dietEstimated: Boolean(intake) } : undefined;
}

const joinNames = (names: string[]) =>
  names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** The overall wellness score is shown only when at least this many pillars were assessed (fewer is too thin to sum up). */
export const MIN_PILLARS_FOR_SCORE = 3;

/** True when the overall 0–100 wellness score should be shown (enough of the picture was assessed). */
export function showsOverallScore(w: AssessmentResult["wellness"] | undefined): boolean {
  return Boolean(w && w.pillars.length >= MIN_PILLARS_FOR_SCORE);
}

/** A nutrient name mid-sentence: "vitamin B12", "iron" (label names like "Vitamin D3" read as "vitamin D"). */
const inText = (name: string) => {
  const n = name.replace(/^Vitamin D3$/, "Vitamin D");
  return n.startsWith("Vitamin ") ? `vitamin ${n.slice(8)}` : n.toLowerCase();
};

/**
 * The report's opening: one headline that answers "what's missing and how
 * COMPLETE+ fills it", then a few short points (gaps, focus areas, wellbeing,
 * BMI, safety). Everything else lives in its own section — no repeats here.
 */
/**
 * A stored report as it reads with the gaps section switched off (setting
 * `showGaps: false`): no gaps, and the takeaway and summary points rebuilt
 * without them. Everything it needs is already in the stored result.
 */
export function withoutGaps(r: AssessmentResult): AssessmentResult {
  if (!r.gaps) return r;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { gaps: _gaps, ...rest } = r;
  return { ...rest, findings: buildFindings({ name: r.name, areas: r.areas, safety: r.safety, showProduct: r.showProduct, wellness: r.wellness, body: r.body }) };
}

export function buildFindings(input: {
  name?: string;
  areas: ResultArea[];
  safety: AssessmentResult["safety"];
  showProduct: boolean;
  gaps?: GapReport;
  wellness?: AssessmentResult["wellness"];
  body?: AssessmentResult["body"];
}): NonNullable<AssessmentResult["findings"]> {
  const who = input.name ? `${input.name}, your` : "Your";
  const points: Finding[] = [];

  if (!input.showProduct) {
    const stop = input.safety.notes.find((n) => n.level === "stop");
    return {
      headline: `${who} answers show COMPLETE+ isn't the right fit right now.`,
      points: stop ? [{ kind: "safety", text: `${stop.title}. ${stop.message}` }] : [],
    };
  }

  const names = input.areas.map((a) => a.name);
  const gaps = input.gaps?.items ?? [];
  let headline: string;
  if (input.gaps && gaps.length) {
    const covered = gaps.filter((g) => g.status === "covered").length;
    const rest = gaps.length - covered;
    const fill =
      covered === gaps.length
        ? "One daily serve of COMPLETE+ covers all of them."
        : covered === 0
          ? "One daily serve of COMPLETE+ adds to each, and a few food changes close the rest."
          : `One daily serve of COMPLETE+ covers ${covered} fully; the other ${rest} also need a few food changes.`;
    headline = `${who} meals are low in ${gaps.length} nutrient${gaps.length === 1 ? "" : "s"}. ${fill}`;
    points.push({ kind: "diet", text: `Biggest gaps from your meals: ${joinNames(gaps.slice(0, 3).map((g) => inText(g.name)))}.` });
  } else if (input.gaps) {
    headline = `${who} usual meals already give about your full daily need of every vitamin and mineral we could estimate.`;
  } else {
    headline = names.length
      ? `${who} chosen focus area${names.length === 1 ? " is" : "s are"} ${joinNames(names)}.`
      : `${who} answers didn't include a focus area — COMPLETE+ covers everyday nutrition.`;
  }

  // The headline names the focus areas when there's no gap estimate; otherwise they get their own point.
  if (names.length && input.gaps) {
    points.push({ kind: "focus", text: `Your focus area${names.length === 1 ? "" : "s"}: ${joinNames(names)}.` });
  }

  if (input.wellness) {
    const w = input.wellness;
    const of = w.pillars.length + (w.notAssessed?.length ?? 0);
    points.push(
      showsOverallScore(w)
        ? { kind: "wellness", text: `Wellness score: ${w.score}/100 (${w.label}), from the ${w.pillars.length} of ${of} areas you answered about.` }
        : {
            kind: "wellness",
            text: `Wellbeing: we looked at ${joinNames(w.pillars.map((p) => p.name.toLowerCase()))} — ${w.pillars.length} of ${of} areas, too few for an overall score.`,
          },
    );
  }

  if (input.body) {
    const b = input.body;
    const range = b.standard === "asian" ? `18.5–22.9 for ${b.population ?? "Asian adults"}` : "18.5–24.9";
    const where = b.category === "healthy" ? "in the healthy range" : b.category === "underweight" ? "below the healthy range" : "above the healthy range";
    points.push({
      kind: "body",
      text: `Your BMI is ${b.bmi.toFixed(1)} — ${where} (${range}). For your height, a healthy weight is about ${b.healthyRange[0]}–${b.healthyRange[1]} kg.`,
    });
  }

  const flagged = input.safety.notes.filter((n) => n.level === "consult" || n.level === "caution");
  points.push(
    flagged.length
      ? { kind: "safety", text: `Check with your doctor before starting: ${joinNames(flagged.map((n) => lowerFirst(n.title)))}.` }
      : { kind: "safety", text: "No safety concerns came up in your answers." },
  );

  return { headline, points };
}

/** "2,600 mg" → 2600; anything not in mg (e.g. CFU) → undefined. */
export function doseMg(dose: string | undefined): number | undefined {
  const m = dose?.match(/^([\d,.]+)\s*mg$/i);
  return m ? Number(m[1].replace(/,/g, "")) : undefined;
}

/** The formula grouped by blend (largest first), with the ingredients that support this person's focus areas. */
export function buildBlends(kb: KnowledgeBase, supporting: Set<string>): BlendSummary[] {
  const byBlend = new Map<string, { dose: string; names: string[]; forYou: string[] }>();
  for (const i of kb.ingredients) {
    if (!i.blend || i.blend === "Other Ingredients") continue;
    const dose = i.blendDose ?? (i.nutrient ? `${kb.ingredients.filter((x) => x.blend === i.blend).length} nutrients` : "");
    const b = byBlend.get(i.blend) ?? { dose, names: [], forYou: [] };
    b.names.push(i.name);
    if (supporting.has(i.key)) b.forYou.push(i.name);
    byBlend.set(i.blend, b);
  }
  return [...byBlend.entries()]
    .map(([name, b]) => ({ name, dose: b.dose, mg: doseMg(b.dose), total: b.names.length, forYou: b.forYou.length, forYouNames: b.forYou }))
    .sort((a, b) => (b.mg ?? -1) - (a.mg ?? -1) || b.total - a.total);
}

/**
 * The six pillars. A pillar is scored only when the person answered one of
 * its `questions` (or ticked its `checkin` item); otherwise it's "not
 * assessed" — never assumed to be fine. Four read from area need (symptoms &
 * habits), activity from its own answer.
 */
const PILLARS: { key: string; name: string; areas?: string[]; questions: string[]; checkin?: string[] }[] = [
  { key: "nutrition", name: "Nutrition", areas: ["nutrients"], questions: ["diet_week", "diet"] },
  { key: "sleep", name: "Sleep", areas: ["sleep"], questions: ["sleep", "sleep_hours"], checkin: ["sleep"] },
  { key: "mind", name: "Stress & mind", areas: ["stress", "focus"], questions: ["stress", "stress_impact", "focus", "focus_type"], checkin: ["stress", "focus"] },
  { key: "activity", name: "Activity", questions: ["activity"] },
  { key: "digestion", name: "Digestion", areas: ["gut"], questions: ["gut", "gut_issues"], checkin: ["gut"] },
  { key: "immunity", name: "Immunity", areas: ["immunity"], questions: ["colds", "recovery"], checkin: ["colds"] },
];
const ACTIVITY_SCORE: Record<string, number> = { sitting: 35, light: 65, regular: 85, intense: 90 };
/** Need at or above this share of an area's maximum counts as a pillar score of 0. */
const NEED_FOR_ZERO = 0.7;

export function wellnessLabel(score: number): string {
  return score >= 85 ? "Excellent" : score >= 70 ? "Good" : score >= 50 ? "Fair" : "Needs attention";
}

/** The questions behind a pillar that this person answered (and the check-in, if they ticked its item). */
export function pillarEvidence(p: (typeof PILLARS)[number], answers: Answers): string[] {
  const asked = p.questions.filter((k) => answers[k] && !isEmpty(answers[k]));
  const ticked = p.checkin?.some((v) => answers.checkin?.values?.includes(v)) ? ["checkin"] : [];
  return [...asked, ...ticked];
}

const isEmpty = (a: NonNullable<Answers[string]>) =>
  !a.values?.length && a.number === undefined && !a.text && !(a.grid && Object.keys(a.grid).length);

/**
 * Overall wellness score, 0–100 — higher means doing better (the opposite of
 * the focus-area "match"). Each assessed pillar is 100 minus how strongly the
 * person's symptoms and habits point to that area; picking an area as a
 * priority is a goal, not a problem, so priorities don't lower the score.
 * Pillars nobody asked about are left out of the average and listed as not
 * assessed.
 */
export function buildWellness(kb: KnowledgeBase, answers: Answers): AssessmentResult["wellness"] {
  // The current assessment asks a fact per pillar; older question sets use the area-score method below.
  if (hasHealthFacts(answers)) return buildHealthScore(answers, kb.settings.wellness?.weights ?? {});
  const priorityQ = kb.questions.find((q) => q.isPriorityQuestion)?.key;
  const without = Object.fromEntries(Object.entries(answers).filter(([k]) => k !== priorityQ));
  const ctx = buildContext(kb, without);
  const max = maxScores({ ...kb, questions: kb.questions.filter((q) => q.key !== priorityQ) });
  const areaKeys = new Set(kb.areas.map((a) => a.key));
  const weights = kb.settings.wellness?.weights ?? {};

  const pillars: WellnessPillar[] = [];
  const notAssessed: { key: string; name: string; mentioned?: boolean }[] = [];
  for (const p of PILLARS) {
    const evidence = pillarEvidence(p, answers);
    if (p.areas) {
      const present = p.areas.filter((a) => areaKeys.has(a) && max[a]);
      if (!present.length) continue;
      // A check-in tick alone says there's something, not how much — scoring it
      // would show "doing well" next to a problem the person just reported.
      if (!evidence.some((k) => k !== "checkin")) {
        notAssessed.push({ key: p.key, name: p.name, ...(evidence.length ? { mentioned: true } : {}) });
        continue;
      }
      const need = present.reduce((s, a) => s + Math.min(1, (ctx.scores[a] ?? 0) / max[a]), 0) / present.length;
      pillars.push({ key: p.key, name: p.name, score: Math.round(100 * (1 - Math.min(1, need / NEED_FOR_ZERO))), evidence });
    } else {
      const v = answers.activity?.values?.[0];
      if (v && ACTIVITY_SCORE[v] !== undefined) pillars.push({ key: p.key, name: p.name, score: ACTIVITY_SCORE[v], evidence });
      else notAssessed.push({ key: p.key, name: p.name });
    }
  }
  if (!pillars.length) return undefined;
  const w = (k: string) => weights[k] ?? 1;
  const totalW = pillars.reduce((s, p) => s + w(p.key), 0);
  const score = Math.round(pillars.reduce((s, p) => s + p.score * w(p.key), 0) / (totalW || 1));
  return { score, label: wellnessLabel(score), pillars, ...(notAssessed.length ? { notAssessed } : {}) };
}
