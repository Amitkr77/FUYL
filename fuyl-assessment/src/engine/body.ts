import type { Answers, AssessmentResult } from "./types";

type Body = NonNullable<AssessmentResult["body"]>;

/**
 * BMI cut-offs. People in India (or who didn't say) use the Asian-Indian
 * ones (WHO Asia-Pacific; ICMR / Indian consensus guidelines): healthy
 * 18.5–22.9, overweight 23–24.9, obesity 25+. Everyone else uses the WHO
 * international ones: healthy 18.5–24.9, overweight 25–29.9, obesity 30+.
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

/** BMI from the height (cm) and weight (kg) answers, with its category and the healthy weight range for that height. */
export function buildBody(answers: Answers, primary: "india" | "global"): AssessmentResult["body"] {
  const heightCm = answers.height?.number;
  const weightKg = answers.weight?.number;
  if (!heightCm || !weightKg) return undefined;
  const m2 = (heightCm / 100) ** 2;
  const bmi = Math.round((weightKg / m2) * 10) / 10;
  const standard = primary === "india" ? "asian" : "who";
  const cut = BMI_CUTS[standard];
  const category: Body["category"] = bmi < cut.under ? "underweight" : bmi < cut.over ? "healthy" : bmi < cut.obese ? "overweight" : "obese";
  const healthyRange: [number, number] = [Math.ceil(cut.under * m2), Math.floor((cut.over - 0.1) * m2)];
  return { heightCm, weightKg, bmi, category, label: BMI_LABEL[category], standard, healthyRange };
}
