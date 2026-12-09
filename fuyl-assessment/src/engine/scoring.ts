import { likelyGaps } from "./findings";
import type { Answer, Answers, Effect, EvalContext, KnowledgeBase, NumberBand, Option, Question } from "./types";

export function bandFor(q: Question, n: number | undefined): NumberBand | undefined {
  if (typeof n !== "number" || !q.bands) return undefined;
  return q.bands.find((b) => (b.min === undefined || n >= b.min) && (b.max === undefined || n <= b.max));
}

/** The options / band actually chosen for a question. */
export function selectedOptions(q: Question, answers: Answers): Option[] {
  const vals = answers[q.key]?.values ?? [];
  return (q.options ?? []).filter((o) => vals.includes(o.value));
}

/**
 * A text answer's effects from its keyword map: every entry whose words appear
 * in the answer (whole-word, any case), or the fallback entry (no words) when
 * none did.
 */
export function keywordMatches(q: Question, answer: Answer | undefined): Effect[] {
  const text = answer?.text;
  if (!q.keywordEffects?.length || !text?.trim()) return [];
  // Areas matched by the AI (validated to be areas this question can score) win over keywords.
  if (answer?.values?.length) {
    const picked = matchableAreas(q).filter((e) => answer.values!.includes(e.area));
    if (picked.length) return picked;
  }
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
  const hit = q.keywordEffects.filter((k) => k.words.some((w) => t.includes(` ${w.toLowerCase()}`)));
  const chosen = hit.length ? hit : q.keywordEffects.filter((k) => !k.words.length);
  return chosen.flatMap((k) => k.effects);
}

/** The areas a goal question can be matched to: one positive effect per area, in KB order. */
export function matchableAreas(q: Question): Effect[] {
  const seen = new Set<string>();
  return (q.keywordEffects ?? [])
    .flatMap((k) => k.effects)
    .filter((e) => e.weight > 0 && (seen.has(e.area) ? false : (seen.add(e.area), true)));
}

/** Effects + flags contributed by one answered question. */
export function contributions(q: Question, answers: Answers): { effects: Effect[]; flags: string[] } {
  if (q.type === "number") {
    const band = bandFor(q, answers[q.key]?.number);
    return { effects: band?.effects ?? [], flags: band?.flags ?? [] };
  }
  if (q.type === "text") return { effects: keywordMatches(q, answers[q.key]), flags: [] };
  if (q.type === "grid") {
    const g = answers[q.key]?.grid ?? {};
    return { effects: (q.rows ?? []).flatMap((r) => (g[r.key] ? (r.effects?.[g[r.key]] ?? []) : [])), flags: [] };
  }
  const opts = selectedOptions(q, answers);
  return {
    effects: opts.flatMap((o) => o.effects ?? []),
    flags: opts.flatMap((o) => o.flags ?? []),
  };
}

/**
 * Build the evaluation context (scores + flags) from answers. Only questions
 * present in `answers` contribute; callers prune hidden answers first.
 */
/**
 * Scores, flags and (when gap-driven questions are on) likely nutrient gaps.
 * Pass `gaps` to reuse a set already worked out (prune does, from the full answers).
 */
export function buildContext(kb: KnowledgeBase, answers: Answers, gaps?: Set<string>): EvalContext {
  const scores: Record<string, number> = {};
  const flags = new Set<string>();
  for (const q of kb.questions) {
    if (!answers[q.key]) continue;
    const { effects, flags: f } = contributions(q, answers);
    for (const e of effects) scores[e.area] = (scores[e.area] ?? 0) + e.weight;
    f.forEach((x) => flags.add(x));
  }
  const g = gaps ?? likelyGaps(kb, answers);
  return { answers, scores, flags, ...(g ? { gaps: g } : {}) };
}

/**
 * The best score each area could reach if the user picked the strongest
 * options everywhere. Used to turn raw scores into a 0–100 "match".
 * (An upper bound: it ignores branching, so real matches are conservative.)
 */
export function maxScores(kb: KnowledgeBase): Record<string, number> {
  const max: Record<string, number> = {};
  const add = (area: string, w: number) => (max[area] = (max[area] ?? 0) + w);

  for (const q of kb.questions) {
    const perArea: Record<string, number[]> = {};
    const push = (effects: Effect[] | undefined) => {
      const local: Record<string, number> = {};
      for (const e of effects ?? []) if (e.weight > 0) local[e.area] = (local[e.area] ?? 0) + e.weight;
      for (const [a, w] of Object.entries(local)) (perArea[a] ??= []).push(w);
    };
    if (q.type === "grid") {
      // Each row counts once, at its strongest answer.
      for (const r of q.rows ?? []) {
        const best: Record<string, number> = {};
        for (const effects of Object.values(r.effects ?? {})) {
          const local: Record<string, number> = {};
          for (const e of effects) if (e.weight > 0) local[e.area] = (local[e.area] ?? 0) + e.weight;
          for (const [a, w] of Object.entries(local)) best[a] = Math.max(best[a] ?? 0, w);
        }
        for (const [a, w] of Object.entries(best)) add(a, w);
      }
      continue;
    }
    if (q.type === "number") q.bands?.forEach((b) => push(b.effects));
    else if (q.type === "text") q.keywordEffects?.forEach((k) => push(k.effects));
    else q.options?.forEach((o) => push(o.effects));

    for (const [area, weights] of Object.entries(perArea)) {
      if (q.type === "multi") {
        const k = q.scoreTop ?? q.maxSelect ?? weights.length;
        const top = [...weights].sort((x, y) => y - x).slice(0, k);
        add(area, top.reduce((s, w) => s + w, 0));
      } else {
        add(area, Math.max(...weights));
      }
    }
  }
  return max;
}
