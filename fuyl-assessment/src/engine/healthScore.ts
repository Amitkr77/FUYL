import type { Answers, AssessmentResult, WellnessPillar } from "./types";

/**
 * Overall Health Score from the assessment's health-score facts. Each pillar
 * is scored 0–100 from fixed tables (higher is better), the overall score is
 * their weighted average, and smoking / regular alcohol take a few points off.
 *
 * Reports from Dec 2026 may have a fact under key + "_g" (it was asked in the
 * health score instead of with its priority) — either is read.
 */

const TABLE: Record<string, Record<string, number>> = {
  fruit_veg: { "0_1": 30, "2_3": 65, "4p": 95 },
  protein_meals: { every: 95, most: 75, one: 45, rarely: 20 },
  water: { lt1: 30, "1_2": 60, "2_3": 90, "3p": 95 },
  sleep_hours: { lt5: 20, "5_6": 45, "6_7": 70, "7_8": 95, "8p": 85 },
  sleep_quality: { well: 95, falling: 50, waking: 50, tired: 50 },
  stress_level: { low: 95, moderate: 70, high: 40, very: 20 },
  exercise: { "0": 20, "1_2": 50, "3_4": 80, "5p": 95 },
  digestion: { good: 95, sometimes: 65, often: 35 },
  gut_freq: { occasional: 65, weekly: 45, daily: 25 },
  colds: { "0_1": 95, "2_3": 70, "4p": 40 },
};

/** Points off the overall score for habits that affect every pillar. */
const PENALTY: Record<string, Record<string, number>> = {
  smoke: { yes: 8 },
  alcohol: { weekly: 4, most: 8 },
};

const value = (a: Answers, key: string): string | undefined => (a[key] ?? a[`${key}_g`])?.values?.[0];
const scoreOf = (a: Answers, key: string): number | undefined => {
  const v = value(a, key);
  return v === undefined ? undefined : TABLE[key]?.[v];
};
const which = (a: Answers, key: string) => (a[key] ? key : a[`${key}_g`] ? `${key}_g` : undefined);
const avg = (xs: (number | undefined)[]) => {
  const n = xs.filter((x): x is number => x !== undefined);
  return n.length ? Math.round(n.reduce((s, x) => s + x, 0) / n.length) : undefined;
};

/** Sleep quality: from the question, or — for people who chose sleep — from how many sleep concerns they picked. */
function sleepQuality(a: Answers): number | undefined {
  const q = scoreOf(a, "sleep_quality");
  if (q !== undefined) return q;
  const picked = a.concern_sleep?.values?.length;
  return picked ? (picked > 1 ? 35 : 50) : undefined;
}

interface PillarDef {
  key: string;
  name: string;
  score: (a: Answers) => number | undefined;
  facts: string[];
}

const PILLARS: PillarDef[] = [
  { key: "nutrition", name: "Nutrition", score: (a) => avg([scoreOf(a, "protein_meals"), scoreOf(a, "fruit_veg"), scoreOf(a, "water")]), facts: ["diet", "protein_meals", "fruit_veg", "water"] },
  { key: "sleep", name: "Sleep", score: (a) => avg([scoreOf(a, "sleep_hours"), sleepQuality(a)]), facts: ["sleep_hours", "sleep_quality", "concern_sleep"] },
  { key: "mind", name: "Stress", score: (a) => scoreOf(a, "stress_level"), facts: ["stress_level"] },
  { key: "activity", name: "Activity", score: (a) => scoreOf(a, "exercise"), facts: ["exercise"] },
  { key: "digestion", name: "Digestion", score: (a) => scoreOf(a, "digestion") ?? scoreOf(a, "gut_freq"), facts: ["digestion", "gut_freq", "concern_gut"] },
  { key: "immunity", name: "Immunity", score: (a) => scoreOf(a, "colds"), facts: ["colds"] },
];

/** True when these answers come from the health-score questions (not an older question set). */
export function hasHealthFacts(a: Answers): boolean {
  return ["protein_meals", "fruit_veg", "water", "sleep_hours", "stress_level", "exercise", "digestion", "gut_freq", "colds"].some((k) => which(a, k));
}

export function buildHealthScore(answers: Answers, weights: Record<string, number> = {}): AssessmentResult["wellness"] {
  const pillars: WellnessPillar[] = [];
  const notAssessed: { key: string; name: string }[] = [];
  for (const p of PILLARS) {
    const score = p.score(answers);
    const evidence = p.facts.map((f) => which(answers, f)).filter((k): k is string => Boolean(k));
    if (score === undefined) notAssessed.push({ key: p.key, name: p.name });
    else pillars.push({ key: p.key, name: p.name, score, evidence });
  }
  if (!pillars.length) return undefined;
  const w = (k: string) => weights[k] ?? 1;
  const totalW = pillars.reduce((s, p) => s + w(p.key), 0);
  const base = pillars.reduce((s, p) => s + p.score * w(p.key), 0) / (totalW || 1);
  const penalty = Object.entries(PENALTY).reduce((s, [k, t]) => s + (t[answers[k]?.values?.[0] ?? ""] ?? 0), 0);
  const score = Math.max(0, Math.round(base - penalty));
  return { score, label: label(score), pillars, ...(notAssessed.length ? { notAssessed } : {}) };
}

function label(score: number): string {
  return score >= 85 ? "Excellent" : score >= 70 ? "Good" : score >= 50 ? "Fair" : "Needs attention";
}
