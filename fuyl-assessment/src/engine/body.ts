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

const BASE_ADVICE: Record<Body["category"], string> = {
  underweight:
    "Aim for a small calorie surplus: add an extra snack or a bigger portion with protein at each meal, and strength-train 2–3 times a week so you gain muscle, not just weight.",
  healthy: "Eat at maintenance calories with protein at every meal, and keep moving — about 150 minutes of activity a week plus some strength work keeps you here.",
  overweight:
    "A modest calorie deficit (about 300–500 kcal a day) with protein-rich meals and regular exercise for a few months can bring you into the healthy range — about 0.5 kg a week is a good pace.",
  obese:
    "A steady calorie deficit, protein-rich meals and daily activity for a few months is the place to start. A doctor or dietitian can help you plan it safely and check things like blood sugar and BP.",
};

/**
 * Short advice for where the BMI sits, adjusted for what the person told us
 * about protein and exercise. Fixed wording (reviewed once), not AI-written,
 * so the web report, PDF and email always say the same thing.
 */
export function bmiAdvice(category: Body["category"], opts: { protein?: string; exercise?: string } = {}): string[] {
  const out = [BASE_ADVICE[category]];
  const lowProtein = opts.protein === "one" || opts.protein === "rarely";
  const lowActivity = opts.exercise === "0" || opts.exercise === "1_2";
  if (lowProtein) out.push("You told us few of your meals have protein — adding dal, paneer, curd, eggs or soy to each meal is your first step.");
  if (lowActivity)
    out.push(category === "underweight" ? "Start strength work with bodyweight moves — squats, push-ups, lunges — 2–3 times a week." : "Start with a brisk 30-minute walk on most days, then add strength work twice a week.");
  return out;
}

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
  const olderAdult = Boolean(age && age >= 65);
  const pick = (k: string) => (answers[k] ?? answers[`${k}_g`])?.values?.[0];
  const advice = bmiAdvice(category, { protein: pick("protein_meals"), exercise: pick("exercise") });
  return {
    heightCm,
    weightKg,
    bmi,
    category,
    label: BMI_LABEL[category],
    standard,
    ...(population ? { population } : {}),
    ...(olderAdult ? { olderAdult: true } : {}),
    healthyRange,
    advice,
  };
}
