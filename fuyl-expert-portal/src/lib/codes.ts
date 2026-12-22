import type { Profession } from "./domain/types";

/** Two letters for each profession in an expert's code (FE + this + first name + discount). */
export const PROFESSION_CODE: Record<Profession, string> = {
  nutritionist: "NR",
  dietitian: "DT",
  doctor: "DR",
  gym_trainer: "GT",
  yoga_instructor: "YT",
  life_coach: "LC",
  other: "OT",
};

const TITLES = new Set(["DR", "MR", "MRS", "MS", "MISS", "PROF", "SHRI", "SMT"]);

/**
 * Candidate discount codes for an expert, best first: FE + profession + first
 * name + client discount, e.g. Anupam, nutritionist, 10% off → FENRANUPAM10.
 * When that's taken, a number goes before the discount (FENRANUPAM210, …).
 */
export function codeCandidates(fullName: string, profession: Profession, discountPercent: number): string[] {
  const words = fullName.toUpperCase().replace(/[^A-Z ]/g, " ").split(/\s+/).filter(Boolean);
  const first = (words.find((w) => !TITLES.has(w)) ?? words[0] ?? "EXPERT").slice(0, 10);
  const stem = `FE${PROFESSION_CODE[profession]}${first}`;
  const d = String(Math.round(discountPercent));
  return [`${stem}${d}`, ...Array.from({ length: 98 }, (_, i) => `${stem}${i + 2}${d}`)];
}
