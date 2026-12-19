/**
 * The standard assessment's fixed question bank (workbook, Questions tab).
 * Texts, options and points match the workbook; tests/std/rules.test.ts checks
 * that they stay in step after every import.
 */
import { AREAS, concernsOf, type AreaId, type Diet } from "./rules";

export type PillarId = "nutrition" | "sleep" | "stress" | "activity" | "digestion" | "immunity";

export interface Option {
  id: string;
  label: string;
  /** Pillar questions: points 0–100. */
  points?: number;
  /** "None": picking it clears the others (multi-select). */
  exclusive?: boolean;
  /** "Other (type it)": shows a text box. */
  text?: boolean;
}

export interface Question {
  id: string;
  text: string;
  hint?: string;
  kind: "single" | "multi" | "body" | "contact";
  options: Option[];
  /** Multi-select limit. */
  max?: number;
  pillar?: PillarId;
  /** Weight inside its pillar (Scoring tab). */
  weight?: number;
}

const opts = (labels: string[], points?: number[]): Option[] =>
  labels.map((label, i) => ({ id: String(i), label, ...(points ? { points: points[i] } : {}) }));

export const AGE_OPTIONS: Option[] = [
  { id: "u18", label: "Under 18" },
  { id: "18-24", label: "18–24" },
  { id: "25-34", label: "25–34" },
  { id: "35-44", label: "35–44" },
  { id: "45-54", label: "45–54" },
  { id: "55-64", label: "55–64" },
  { id: "65+", label: "65+" },
];

export const DIETS: { id: Diet; label: string }[] = [
  { id: "veg", label: "Vegetarian" },
  { id: "egg", label: "Eggetarian" },
  { id: "nonveg", label: "Non-vegetarian" },
  { id: "vegan", label: "Vegan" },
  { id: "jain", label: "Jain" },
];

/** S1 options, in workbook order. */
export const CONDITIONS: Option[] = [
  { id: "none", label: "None", exclusive: true },
  { id: "bp", label: "High blood pressure" },
  { id: "sugar", label: "Diabetes or high blood sugar" },
  { id: "thyroid", label: "Thyroid" },
  { id: "cholesterol", label: "High cholesterol" },
  { id: "heart", label: "Heart condition" },
  { id: "thinners", label: "Blood thinners" },
  { id: "liver", label: "Liver condition" },
  { id: "kidney", label: "Kidney condition" },
  { id: "other", label: "Other (type it)", text: true },
];

/** SU1 options, with the workbook supplement each one matches (for "you already take this"). */
export const CURRENT_SUPPLEMENTS: (Option & { sup?: string[] })[] = [
  { id: "none", label: "None", exclusive: true },
  { id: "multivitamin", label: "Multivitamin", sup: ["SUP-10"] },
  { id: "vitd", label: "Vitamin D", sup: ["SUP-13"] },
  { id: "b12", label: "Vitamin B12", sup: ["SUP-11"] },
  { id: "omega3", label: "Omega-3 / fish oil", sup: ["SUP-17"] },
  { id: "protein", label: "Protein powder", sup: ["SUP-27"] },
  { id: "probiotics", label: "Probiotics", sup: ["SUP-04", "SUP-05"] },
  { id: "ashwagandha", label: "Ashwagandha", sup: ["SUP-15"] },
  { id: "magnesium", label: "Magnesium", sup: ["SUP-14"] },
  { id: "biotin", label: "Biotin", sup: ["SUP-25"] },
  { id: "iron", label: "Iron", sup: ["SUP-12"] },
  { id: "calcium", label: "Calcium", sup: ["SUP-30"] },
  { id: "greens", label: "Greens powder" },
  { id: "isabgol", label: "Isabgol", sup: ["SUP-01"] },
  { id: "other", label: "Other (type it)", text: true },
];

/** R13: protein examples by diet. */
export const PROTEIN_EXAMPLES: Record<Diet, string> = {
  veg: "e.g. a full katori of dal with curd, or a palm-sized piece of paneer, or a bowl of sprouts",
  jain: "e.g. a full katori of dal with curd, or a palm-sized piece of paneer, or a bowl of sprouts",
  egg: "e.g. a full katori of dal with curd, 2 eggs, or a palm-sized piece of paneer",
  nonveg: "e.g. a full katori of dal with curd, 2 eggs, or a palm-sized piece of paneer, chicken or fish",
  vegan: "e.g. a full katori of dal, a palm-sized piece of tofu, soy chunks or a bowl of sprouts",
};

/** Pillar questions (Questions tab, steps 5). */
export const PILLAR_QUESTIONS: Question[] = [
  {
    id: "N1",
    text: "On a typical day, how many servings of fruit and vegetables do you eat?",
    hint: "1 serving = 1 fruit or 1 katori sabzi",
    kind: "single",
    pillar: "nutrition",
    weight: 0.35,
    options: opts(["0–1", "2–3", "Exactly 4", "5 or more"], [10, 40, 70, 100]),
  },
  {
    id: "N2",
    text: "How many of your main meals are protein-rich?",
    kind: "single",
    pillar: "nutrition",
    weight: 0.3,
    options: opts(["None", "1 meal", "2 meals", "All 3 meals"], [10, 40, 70, 100]),
  },
  {
    id: "N3",
    text: "How often do you eat outside food, ordered meals or packaged snacks?",
    kind: "single",
    pillar: "nutrition",
    weight: 0.25,
    options: opts(["Daily", "4–6 times a week", "1–3 times a week", "Rarely"], [10, 40, 70, 100]),
  },
  {
    id: "N4",
    text: "How much water do you drink in a day?",
    kind: "single",
    pillar: "nutrition",
    weight: 0.1,
    options: opts(["Under 1 litre", "1–2 litres", "2–3 litres", "Over 3 litres"], [10, 50, 90, 100]),
  },
  {
    id: "SL1",
    text: "How many hours do you usually sleep at night?",
    kind: "single",
    pillar: "sleep",
    weight: 0.5,
    options: opts(["Under 5", "5–6", "6–7", "7–9", "Over 9"], [10, 40, 70, 100, 70]),
  },
  {
    id: "SL2",
    text: "How rested do you feel when you wake up?",
    kind: "single",
    pillar: "sleep",
    weight: 0.5,
    options: opts(["Almost never", "Sometimes", "Mostly", "Almost always"], [10, 50, 80, 100]),
  },
  {
    id: "ST1",
    text: "In the last month, how often have you felt overwhelmed by everything you had to do?",
    kind: "single",
    pillar: "stress",
    weight: 0.6,
    options: opts(["Almost always", "Often", "Sometimes", "Rarely or never"], [10, 35, 70, 100]),
  },
  {
    id: "ST2",
    text: "How often do you get time to switch off and relax?",
    kind: "single",
    pillar: "stress",
    weight: 0.4,
    options: opts(["Almost never", "Rarely", "A few times a week", "Daily"], [10, 35, 70, 100]),
  },
  {
    id: "AC1",
    text: "How many days a week do you exercise or play a sport for 30 minutes or more?",
    kind: "single",
    pillar: "activity",
    weight: 0.7,
    options: opts(["None", "1–2", "3–4", "5 or more"], [10, 40, 80, 100]),
  },
  {
    id: "AC2",
    text: "How would you describe your typical day?",
    kind: "single",
    pillar: "activity",
    weight: 0.3,
    options: opts(["Mostly sitting", "Some walking and moving", "On my feet most of the day"], [30, 60, 100]),
  },
  {
    id: "DG1",
    text: "In the last 2 weeks, how often did you have bloating, acidity or irregular bowels?",
    kind: "single",
    pillar: "digestion",
    weight: 1,
    options: opts(["Daily", "3–5 times a week", "1–2 times a week", "Never"], [10, 40, 70, 100]),
  },
  {
    id: "IM1",
    text: "How many times did you fall sick (cold, cough, fever, infection) in the last 12 months?",
    kind: "single",
    pillar: "immunity",
    weight: 1,
    options: opts(["6 or more", "4–5", "2–3", "0–1"], [10, 40, 70, 100]),
  },
];

export const NG_QUESTIONS: Question[] = [
  {
    id: "NG1",
    text: "On most days, how much time do you spend in direct sunlight?",
    kind: "single",
    options: [
      { id: "low", label: "Under 10 minutes" },
      { id: "mid", label: "10–30 minutes" },
      { id: "high", label: "Over 30 minutes" },
    ],
  },
  {
    id: "NG2",
    text: "How often do you skip a main meal?",
    kind: "single",
    options: [
      { id: "rarely", label: "Rarely" },
      { id: "some", label: "1–3 times a week" },
      { id: "most", label: "Most days" },
    ],
  },
];

export const QUESTION: Record<string, Question> = Object.fromEntries(
  [
    { id: "P1", text: "How old are you?", kind: "single", options: AGE_OPTIONS },
    {
      id: "P2",
      text: "What is your gender?",
      kind: "single",
      options: [
        { id: "male", label: "Male" },
        { id: "female", label: "Female" },
        { id: "na", label: "Prefer not to say" },
      ],
    },
    { id: "P3", text: "Your height and weight", hint: "Used only for your BMI.", kind: "body", options: [] },
    { id: "P4", text: "Which best describes your diet?", kind: "single", options: DIETS },
    { id: "S1", text: "Do you take regular medication or have a diagnosed condition?", hint: "Pick all that apply.", kind: "multi", options: CONDITIONS },
    {
      id: "S2",
      text: "Are you currently pregnant or breastfeeding?",
      kind: "single",
      options: [
        { id: "pregnant", label: "Pregnant" },
        { id: "breastfeeding", label: "Breastfeeding" },
        { id: "no", label: "No" },
      ],
    },
    {
      id: "PR1",
      text: "What would you like to improve?",
      hint: "Pick all that apply.",
      kind: "multi",
      options: [...AREAS.filter((a) => a.id !== "OTH").map((a) => ({ id: a.id, label: a.name })), { id: "OTH", label: "Something else (type it)", text: true }],
    },
    { id: "PR2", text: "Which of these matter most to you right now?", hint: "Pick up to 3.", kind: "multi", max: 3, options: [] },
    ...NG_QUESTIONS,
    ...PILLAR_QUESTIONS,
    {
      id: "SU1",
      text: "Which supplements do you take regularly (most days)?",
      hint: "Pick all that apply.",
      kind: "multi",
      options: CURRENT_SUPPLEMENTS.map(({ sup: _sup, ...o }) => o),
    },
  ].map((q) => [q.id, q as Question]),
);

/** Concern follow-up for an immediate priority (F-xxx): pick up to 2. */
export function followUp(area: AreaId): Question {
  return {
    id: `F-${area}`,
    text: "Which of these affect you most?",
    hint: "Pick up to 2.",
    kind: "multi",
    max: 2,
    options: concernsOf(area).map((c) => ({ id: c.id, label: c.label })),
  };
}

export const PILLARS: { id: PillarId; name: string; questions: string[] }[] = [
  { id: "nutrition", name: "Nutrition", questions: ["N1", "N2", "N3", "N4"] },
  { id: "sleep", name: "Sleep", questions: ["SL1", "SL2"] },
  { id: "stress", name: "Stress", questions: ["ST1", "ST2"] },
  { id: "activity", name: "Activity", questions: ["AC1", "AC2"] },
  { id: "digestion", name: "Digestion", questions: ["DG1"] },
  { id: "immunity", name: "Immunity", questions: ["IM1"] },
];
