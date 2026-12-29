/**
 * "About your practice" → a score → the rate per box FUYL offers.
 * The matrix is FUYL's to edit (Admin → Score matrix); this is the default
 * and the shape it's stored in. Each application keeps the matrix version
 * and the breakdown it was scored with, so later edits don't change it.
 */

export type PracticeQuestionId = "clients" | "fee" | "years" | "standing";
export const PRACTICE_QUESTIONS: PracticeQuestionId[] = ["clients", "fee", "years", "standing"];

export interface MatrixOption {
  label: string;
  points: number;
}
export interface MatrixQuestion {
  id: PracticeQuestionId;
  /** What the expert is asked. */
  question: string;
  /** Short name for the FUYL team's view. */
  short: string;
  /** Exactly three answers, lowest first. */
  options: MatrixOption[];
}
export interface MatrixBand {
  /** Lowest total score in the band (inclusive); bands run up to the next band's min. */
  min: number;
  /** Commission in rupees per box of FUYL Complete+. */
  rate: number;
}
export interface ScoreMatrix {
  version: number;
  questions: MatrixQuestion[];
  /** Sorted by min, the first starting at 0. */
  bands: MatrixBand[];
  updatedAt?: string;
  updatedBy?: string;
}

export const DEFAULT_MATRIX: ScoreMatrix = {
  version: 1,
  questions: [
    {
      id: "clients",
      question: "How many customers do you see in a month?",
      short: "Customers seen in a month",
      options: [
        { label: "Under 20", points: 0 },
        { label: "20 to 60", points: 2 },
        { label: "Over 60", points: 4 },
      ],
    },
    {
      id: "fee",
      question: "What do you charge for a consultation?",
      short: "Consultation fee",
      options: [
        { label: "Under ₹500", points: 0 },
        { label: "₹500 to ₹1,500", points: 1 },
        { label: "Over ₹1,500", points: 2 },
      ],
    },
    {
      id: "years",
      question: "How long have you been in practice?",
      short: "Years in practice",
      options: [
        { label: "Under 3 years", points: 0 },
        { label: "3 to 8 years", points: 1 },
        { label: "Over 8 years", points: 2 },
      ],
    },
    {
      id: "standing",
      question: "Which fits you best today?",
      short: "Standing",
      options: [
        { label: "I'm building my practice", points: 0 },
        { label: "I have my own clinic or an active following", points: 1 },
        { label: "I'm well known in my city or field", points: 2 },
      ],
    },
  ],
  bands: [
    { min: 0, rate: 150 },
    { min: 3, rate: 175 },
    { min: 5, rate: 200 },
    { min: 7, rate: 250 },
    { min: 9, rate: 300 },
  ],
};

/** The expert's answers: the index of the option they picked, per question. */
export type PracticeAnswers = Record<PracticeQuestionId, number>;

export interface PracticeScore {
  score: number;
  rate: number;
  /** Points per question, for the FUYL team. */
  breakdown: Record<PracticeQuestionId, number>;
  matrixVersion: number;
}

export const maxScore = (m: ScoreMatrix) => m.questions.reduce((s, q) => s + Math.max(...q.options.map((o) => o.points)), 0);

export function rateFor(score: number, m: ScoreMatrix): number {
  const bands = [...m.bands].sort((a, b) => a.min - b.min);
  let rate = bands[0]?.rate ?? 0;
  for (const b of bands) if (score >= b.min) rate = b.rate;
  return rate;
}

export function scorePractice(answers: PracticeAnswers, m: ScoreMatrix): PracticeScore {
  const breakdown = {} as Record<PracticeQuestionId, number>;
  let score = 0;
  for (const q of m.questions) {
    const pts = q.options[answers[q.id]]?.points ?? 0;
    breakdown[q.id] = pts;
    score += pts;
  }
  return { score, rate: rateFor(score, m), breakdown, matrixVersion: m.version };
}

/** "0 to 2", "3 to 4", … "9 to 10" for each band, up to the matrix's top score. */
export function bandLabels(m: ScoreMatrix): string[] {
  const bands = [...m.bands].sort((a, b) => a.min - b.min);
  const top = maxScore(m);
  return bands.map((b, i) => {
    const hi = i + 1 < bands.length ? bands[i + 1].min - 1 : top;
    return hi > b.min ? `${b.min} to ${hi}` : `${b.min}`;
  });
}

/** Problems that would make the matrix unusable, in plain words. Empty when it's fine. */
export function matrixProblems(m: ScoreMatrix): string[] {
  const out: string[] = [];
  for (const q of m.questions) {
    if (q.options.length !== 3) out.push(`"${q.short}" needs three answers.`);
    if (q.options.some((o) => !o.label.trim())) out.push(`Every answer for "${q.short}" needs a label.`);
    if (q.options.some((o) => !Number.isInteger(o.points) || o.points < 0 || o.points > 20)) out.push(`Points for "${q.short}" must be whole numbers from 0 to 20.`);
  }
  const bands = [...m.bands].sort((a, b) => a.min - b.min);
  if (!bands.length || bands[0].min !== 0) out.push("The first score band must start at 0.");
  if (new Set(bands.map((b) => b.min)).size !== bands.length) out.push("Two score bands start at the same score.");
  if (bands.some((b) => !Number.isFinite(b.rate) || b.rate < 0 || b.rate > 10000)) out.push("Each rate must be between ₹0 and ₹10,000 a box.");
  if (bands.some((b) => b.min > maxScore(m))) out.push(`A band starts above the highest possible score (${maxScore(m)}).`);
  return out;
}
