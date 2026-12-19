/**
 * Wellness Score (workbook, Scoring tab). Fixed points tables, so the same
 * answers always give the same score.
 *
 *  - Pillar score = Σ(points × weight), supplement credit added (R18), capped
 *    at 100, rounded.
 *  - Wellness Score = average of the six pillar scores, rounded.
 *  - Bands: 80–100 Strong, 60–79 Good, 40–59 Needs attention, below 40 Priority.
 */
import type { Answers } from "./flow";
import { PILLARS, QUESTION, type PillarId } from "./questions";

export type Band = "Strong" | "Good" | "Needs attention" | "Priority";

export const band = (score: number): Band => (score >= 80 ? "Strong" : score >= 60 ? "Good" : score >= 40 ? "Needs attention" : "Priority");

export interface PillarScore {
  id: PillarId;
  name: string;
  score: number;
  band: Band;
  /** Lowest-scoring question (ties: the first); null when every answer scored 70 or more (scoring rule 4). */
  pulledDown: { qid: string; question: string; answer: string; points: number } | null;
  /** Each question with the user's answer, for the writer and the fallback. */
  answers: { qid: string; question: string; answer: string; points: number }[];
  /** R18 note on the Nutrition tile, when a credit was applied. */
  creditNote?: string;
}

export interface Scores {
  wellness: number;
  band: Band;
  pillars: PillarScore[];
}

const takes = (a: Answers, id: string) => a.SU1?.ids.includes(id) ?? false;

/** Points for a question, with the protein-powder lift on N2 (R18). */
function pointsFor(a: Answers, qid: string): { points: number; answer: string } {
  const q = QUESTION[qid];
  const i = q.options.findIndex((o) => o.id === a.A?.[qid]);
  if (i < 0) throw new Error(`No answer for ${qid}`);
  let option = q.options[i];
  if (qid === "N2" && takes(a, "protein")) option = q.options[Math.min(i + 1, q.options.length - 1)];
  return { points: option.points ?? 0, answer: q.options[i].label };
}

export function computeScores(a: Answers): Scores {
  const pillars = PILLARS.map((p): PillarScore => {
    const answers = p.questions.map((qid) => {
      const { points, answer } = pointsFor(a, qid);
      return { qid, question: QUESTION[qid].text, answer, points };
    });
    let raw = answers.reduce((sum, x) => sum + x.points * (QUESTION[x.qid].weight ?? 0), 0);
    const notes: string[] = [];
    if (p.id === "nutrition") {
      if (takes(a, "protein")) notes.push("Includes credit for your protein supplement.");
      if (takes(a, "multivitamin") || takes(a, "greens")) {
        raw += 10;
        notes.push("A multivitamin helps cover vitamins and minerals but not the fibre of fruit and vegetables.");
      }
    }
    const score = Math.round(Math.min(100, raw));
    const lowest = answers.reduce((min, x) => (x.points < min.points ? x : min), answers[0]);
    return {
      id: p.id,
      name: p.name,
      score,
      band: band(score),
      pulledDown: answers.every((x) => x.points >= 70) ? null : lowest,
      answers,
      ...(notes.length ? { creditNote: notes.join(" ") } : {}),
    };
  });
  const wellness = Math.round(pillars.reduce((s, p) => s + p.score, 0) / pillars.length);
  return { wellness, band: band(wellness), pillars };
}

export type BmiBand = "Underweight" | "Healthy" | "Overweight" | "Obese";

/** Asian cut-offs (Scoring tab), with the general suggestion shown for each band (no calorie numbers). */
export const BMI_BANDS: { band: BmiBand; below: number; suggestion: string }[] = [
  { band: "Underweight", below: 18.5, suggestion: "A small calorie surplus, protein at every meal and strength training can help you reach a healthy weight." },
  { band: "Healthy", below: 23, suggestion: "Keep your current intake with protein-rich meals and regular activity." },
  {
    band: "Overweight",
    below: 25,
    suggestion: "A mild calorie deficit with protein-rich meals and regular exercise for a few months can bring this into the healthy range.",
  },
  {
    band: "Obese",
    below: Infinity,
    suggestion: "A steady calorie deficit, protein-rich meals and regular exercise over a few months can help. A doctor or dietitian can guide you.",
  },
];

export interface Bmi {
  value: number;
  band: BmiBand;
  suggestion: string;
}

/** BMI to one decimal, or null when height and weight weren't given (R8). */
export function computeBmi(a: Answers): Bmi | null {
  if (!a.P3 || "skip" in a.P3) return null;
  const m = a.P3.heightCm / 100;
  const exact = a.P3.weightKg / (m * m);
  const value = Math.round(exact * 10) / 10;
  // Band from the rounded value, so the number and the band shown always agree.
  const row = BMI_BANDS.find((b) => value < b.below)!;
  return { value, band: row.band, suggestion: row.suggestion };
}
