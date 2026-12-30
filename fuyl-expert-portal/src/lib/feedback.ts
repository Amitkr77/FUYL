/** Customer feedback after a Free Consultation: labels, tags and the summary maths (client-safe). */

export const RATING_LABEL: Record<number, string> = {
  1: "Poor",
  2: "Not great",
  3: "OK",
  4: "Good",
  5: "Excellent",
};

/** Quick things a customer can tap instead of writing. Ids are stored; labels may be reworded. */
export const FEEDBACK_TAGS = [
  { id: "listened", label: "Listened well", good: true },
  { id: "clear_advice", label: "Clear advice", good: true },
  { id: "on_time", label: "On time", good: true },
  { id: "friendly", label: "Friendly", good: true },
  { id: "rushed", label: "Felt rushed", good: false },
  { id: "late", label: "Didn't join on time", good: false },
  { id: "unclear", label: "Advice wasn't clear", good: false },
] as const;

export type FeedbackTag = (typeof FEEDBACK_TAGS)[number]["id"];

export const TAG_LABEL: Record<string, string> = Object.fromEntries(FEEDBACK_TAGS.map((t) => [t.id, t.label]));

/** Keeps only known tags, once each. */
export function cleanTags(raw: unknown[]): FeedbackTag[] {
  const known = new Set<string>(FEEDBACK_TAGS.map((t) => t.id));
  return [...new Set(raw.map(String).filter((t) => known.has(t)))] as FeedbackTag[];
}

/** Ratings at or below this alert the FUYL team. */
export const LOW_RATING = 2;

export interface RatingSummary {
  average: number | null;
  count: number;
  /** How many ratings of 1..5 (index 0 is 1 star). */
  spread: [number, number, number, number, number];
}

export function summarise(ratings: number[]): RatingSummary {
  const spread: RatingSummary["spread"] = [0, 0, 0, 0, 0];
  let sum = 0;
  let count = 0;
  for (const r of ratings) {
    if (!Number.isInteger(r) || r < 1 || r > 5) continue;
    spread[r - 1]++;
    sum += r;
    count++;
  }
  return { average: count ? Math.round((sum / count) * 10) / 10 : null, count, spread };
}
