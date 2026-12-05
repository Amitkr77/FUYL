import type { Answers, AssessmentResult } from "./types";

type Body = NonNullable<AssessmentResult["body"]>;

/**
 * BMI cut-offs. Asian adults use the WHO Asia-Pacific ones (also the Indian
 * consensus guidelines): healthy 18.5–22.9, overweight 23–24.9, obesity 25+.
 * Everyone else uses the WHO international ones: healthy 18.5–24.9,
 * overweight 25–29.9, obesity 30+.
 */
export const BMI_CUTS = {
  asian: { under: 18.5, over: 23, obese: 25 },
  who: { under: 18.5, over: 25, obese: 30 },
} as const;

export const BMI_LABEL: Record<Body["category"], string> = {
  underweight: "Underweight",
  healthy: "Healthy range",
  overweight: "Overweight",
  obese: "Obesity range",
};

/**
 * Countries whose adults use the Asian cut-offs (South, East and Southeast
 * Asia — the populations the WHO Asia-Pacific guidance was written for).
 */
const ASIAN_COUNTRIES = new Set([
  "in", "pk", "bd", "lk", "np", "bt", "mv", "af",
  "cn", "jp", "kr", "kp", "tw", "hk", "mo", "mn",
  "sg", "my", "th", "vn", "ph", "id", "mm", "kh", "la", "bn", "tl",
]);

/** BMI shown with one decimal everywhere (26.0, not 26). */
export const formatBmi = (bmi: number) => bmi.toFixed(1);

/** BMI from the height (cm) and weight (kg) answers, with its category and the healthy weight range for that height. */
export function buildBody(answers: Answers): AssessmentResult["body"] {
  const heightCm = answers.height?.number;
  const weightKg = answers.weight?.number;
  if (!heightCm || !weightKg) return undefined;
  const country = answers.country?.values?.[0];
  // No country given → the assessment is India-first, so Indian cut-offs.
  const standard = !country || ASIAN_COUNTRIES.has(country) ? "asian" : "who";
  const population = standard === "who" ? undefined : !country || country === "in" ? "Indian adults" : "Asian adults";
  const m2 = (heightCm / 100) ** 2;
  const bmi = Math.round((weightKg / m2) * 10) / 10;
  const cut = BMI_CUTS[standard];
  const category: Body["category"] = bmi < cut.under ? "underweight" : bmi < cut.over ? "healthy" : bmi < cut.obese ? "overweight" : "obese";
  const healthyRange: [number, number] = [Math.ceil(cut.under * m2), Math.floor((cut.over - 0.1) * m2)];
  const age = answers.age?.number;
  return {
    heightCm,
    weightKg,
    bmi,
    category,
    label: BMI_LABEL[category],
    standard,
    ...(population ? { population } : {}),
    ...(age && age >= 65 ? { olderAdult: true } : {}),
    healthyRange,
  };
}
