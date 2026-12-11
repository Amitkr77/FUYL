import { prune } from "./flow";
import { buildBody } from "./body";
import { buildBlends, buildFindings, buildNutrients, buildWellness } from "./findings";
import { buildGaps } from "./gaps";
import { evaluate } from "./conditions";
import { evaluateSafety } from "./safety";
import { bandFor, buildContext, keywordMatches, maxScores } from "./scoring";
import { buildSummary } from "./summary";
import { alreadyTaking, foodsForDiet } from "./concernReport";
import { firstName } from "./text";
import type {
  AreaLevel,
  Answers,
  AssessmentResult,
  CommonIngredient,
  ResultConcern,
  FocusArea,
  KnowledgeBase,
  NotedArea,
  ResultArea,
  ResultIngredient,
} from "./types";

/** Areas the user explicitly picked in the priorities question, in KB option order. */
export function priorityAreas(kb: KnowledgeBase, answers: Answers): string[] {
  const q = kb.questions.find((x) => x.isPriorityQuestion);
  if (!q) return [];
  const picked = answers[q.key]?.values ?? [];
  const chosen = (q.options ?? [])
    .filter((o) => picked.includes(o.value))
    .flatMap((o) => (o.effects ?? []).filter((e) => e.weight > 0).map((e) => e.area));
  // A goal in the person's own words ("Something else") counts as a priority too.
  const typed = kb.questions
    .filter((x) => x.type === "text" && x.keywordEffects?.length && answers[x.key])
    .flatMap((x) => keywordMatches(x, answers[x.key]).filter((e) => e.weight > 0).map((e) => e.area));
  return [...new Set([...chosen, ...typed])];
}

/**
 * What pushed an area up: every answered question (except the priorities pick)
 * that added to it, strongest first. `reasons` are the reviewed phrases of
 * those answers; `evidence` the question keys — so every line in the report
 * can be traced back to an answer.
 */
export function evidenceFor(kb: KnowledgeBase, answers: Answers, area: string, limit = 3): { reasons: string[]; evidence: string[] } {
  const scored: { text?: string; weight: number; key: string }[] = [];
  for (const q of kb.questions) {
    if (!answers[q.key] || q.isPriorityQuestion) continue;
    const pick = (reason: string | undefined, effects: { area: string; weight: number }[] | undefined) => {
      const w = (effects ?? []).filter((e) => e.area === area).reduce((s, e) => s + e.weight, 0);
      if (w > 0) scored.push({ text: reason, weight: w, key: q.key });
    };
    if (q.type === "number") {
      const band = bandFor(q, answers[q.key]?.number);
      pick(band?.reason, band?.effects);
    } else if (q.type === "grid") {
      const g = answers[q.key]?.grid ?? {};
      for (const r of q.rows ?? []) if (g[r.key]) pick(r.reasons?.[g[r.key]], r.effects?.[g[r.key]]);
    } else if (q.type === "text") {
      // A goal in the person's own words is a priority, not a symptom.
      continue;
    } else {
      const vals = answers[q.key]?.values ?? [];
      for (const o of q.options ?? []) if (vals.includes(o.value)) pick(o.reason, o.effects);
    }
  }
  scored.sort((a, b) => b.weight - a.weight);
  const seen = new Set<string>();
  const reasons = scored
    .map((s) => s.text)
    .filter((t): t is string => Boolean(t) && (seen.has(t!) ? false : (seen.add(t!), true)))
    .slice(0, limit);
  return { reasons, evidence: [...new Set(scored.map((s) => s.key))] };
}

/** Answers the gaps section already explains (diet, food check, sunlight, periods, food follow-ups, supplements). */
const GAP_QUESTIONS = ["diet", "diet_week", "sun", "periods", "tea_meals", "nuts_seeds", "supplements"];

/** Every reason text those answers can produce. */
function gapReasonTexts(kb: KnowledgeBase): string[] {
  return kb.questions
    .filter((q) => GAP_QUESTIONS.includes(q.key))
    .flatMap((q) => [...(q.options ?? []).map((o) => o.reason), ...(q.rows ?? []).flatMap((r) => Object.values(r.reasons ?? {}))])
    .filter((t): t is string => Boolean(t));
}

/** Tips whose condition holds come first (they're about this person), then the general ones. */
function tipsFor(area: FocusArea, ctx: ReturnType<typeof buildContext>): string[] {
  const personal = (area.conditionalTips ?? []).filter((t) => evaluate(t.when, ctx)).map((t) => t.text);
  return [...personal, ...area.tips];
}

function levelFor(fraction: number, bands: { high: number; moderate: number }): AreaLevel {
  if (fraction >= bands.high) return "high";
  if (fraction >= bands.moderate) return "moderate";
  return "mild";
}

/**
 * Build the full result from answers. Deterministic: same KB + answers ⇒ same
 * result. Hidden answers are pruned first so stale branches can't leak in.
 */
export interface BuildOptions {
  /**
   * Concern keys matched (by AI, on the server) from what the person typed
   * under "Something else". Only keys in the concern library are used.
   */
  otherConcerns?: string[];
}

export function buildResult(kb: KnowledgeBase, rawAnswers: Answers, opts: BuildOptions = {}): AssessmentResult {
  const answers = prune(kb, rawAnswers);
  const ctx = buildContext(kb, answers);
  const max = maxScores(kb);
  const priorities = priorityAreas(kb, answers);
  const safety = evaluateSafety(kb, ctx);
  const ingByKey = new Map(kb.ingredients.map((i) => [i.key, i]));

  // The report's focus areas are exactly the ones the person chose — nothing
  // is added on top. Ordered by match (the % the user sees), then raw score,
  // then KB order. Other areas their answers touched go to `alsoNoted`.
  const all = kb.areas.map((a) => {
    const score = ctx.scores[a.key] ?? 0;
    return { area: a, score, fraction: max[a.key] ? Math.min(1, score / max[a.key]) : 0, isPriority: priorities.includes(a.key) };
  });
  const byMatch = (x: (typeof all)[number], y: (typeof all)[number]) =>
    y.fraction - x.fraction || y.score - x.score || x.area.order - y.area.order;
  const ranked = all.filter((x) => x.isPriority).sort(byMatch);

  // Each ingredient is listed once, under the highest-ranked area that links
  // it — but no area is left looking thin: if it has fewer than
  // MIN_PER_AREA fresh ingredients, it's topped up with its strongest
  // already-listed ones, marked `sharedWith` (e.g. "Also in Stress").
  const MIN_PER_AREA = Math.min(3, kb.settings.ingredientsPerArea);
  const firstShownIn = new Map<string, string>(); // ingredient key → area name
  // Each reason is shown once: under the first (highest-ranked) area it explains.
  const shownReasons = new Set<string>();
  const areas: ResultArea[] = ranked.map(({ area, fraction, isPriority }) => {
    const linked = [...area.ingredients].sort((a, b) => b.weight - a.weight).filter((ai) => ingByKey.has(ai.key));
    const fresh = linked.filter((ai) => !firstShownIn.has(ai.key)).slice(0, kb.settings.ingredientsPerArea);
    const topUp = linked.filter((ai) => firstShownIn.has(ai.key)).slice(0, Math.max(0, MIN_PER_AREA - fresh.length));
    const ingredients: ResultIngredient[] = [
      ...fresh.map((ai) => ({ ...ingByKey.get(ai.key)!, why: ai.why })),
      ...topUp.map((ai) => ({ ...ingByKey.get(ai.key)!, why: ai.why, sharedWith: firstShownIn.get(ai.key) })),
    ];
    for (const ai of fresh) firstShownIn.set(ai.key, area.name);
    const ev = evidenceFor(kb, answers, area.key, 12);
    const reasons = ev.reasons.filter((r) => !shownReasons.has(r)).slice(0, 3);
    reasons.forEach((r) => shownReasons.add(r));
    return {
      key: area.key,
      name: area.name,
      copy: area.copy,
      level: levelFor(fraction, kb.settings.bands),
      match: Math.round(fraction * 100),
      reasons,
      evidence: ev.evidence,
      ingredients,
      tips: tipsFor(area, ctx).slice(0, 2),
      isPriority,
    };
  });

  // Coverage counts every distinct ingredient supporting the shown areas
  // (not just the ones listed), which is what "covers N of your needs" means.
  const supporting = new Set(
    ranked.flatMap(({ area }) => area.ingredients.map((i) => i.key).filter((k) => ingByKey.has(k))),
  );


  const name = firstName(kb, answers);
  const showProduct = safety.level !== "stop";
  const nutrients = buildNutrients(kb, answers);
  const gaps = showProduct && kb.settings.showGaps !== false ? buildGaps(answers, nutrients) : undefined;
  const wellness = showProduct ? buildWellness(kb, answers) : undefined;
  const body = buildBody(answers);
  const shownKeys = new Set(areas.map((a) => a.key));
  // Mentioned but not chosen: only areas with a real, phrased reason from an answer.
  // Each reason is shown once across the list (e.g. "fried food most days" would
  // otherwise repeat under liver, energy and blood sugar); an area left with no
  // new reason is dropped.
  // Reasons already in the report (focus areas, and — when there's a gaps section — the diet,
  // sunlight, periods and other food answers it explains) aren't repeated here.
  const usedReasons = new Set<string>(shownReasons);
  if (gaps) for (const t of gapReasonTexts(kb)) usedReasons.add(t);
  const alsoNoted: NotedArea[] = [];
  for (const { area } of all.filter((x) => !x.isPriority && x.score > 0).sort(byMatch)) {
    if (alsoNoted.length >= 4) break;
    const ev = evidenceFor(kb, answers, area.key, 5);
    const fresh = ev.reasons.filter((r) => !usedReasons.has(r)).slice(0, 2);
    if (!fresh.length) continue;
    fresh.forEach((r) => usedReasons.add(r));
    alsoNoted.push({ key: area.key, name: area.name, reasons: fresh, evidence: ev.evidence });
  }
  // Report sections 2–4: the concerns picked for each priority, in report order.
  // Sections 2–4: the concerns picked for each priority, then any matched (by AI) from "Something else".
  const diet = answers.diet?.values?.[0];
  const taking = answers.supplements?.values ?? [];
  const toResultConcern = (c: NonNullable<KnowledgeBase["concerns"]>[number], fromOther: boolean): ResultConcern | null => {
    const area = kb.areas.find((a) => a.key === c.area);
    if (!area) return null;
    // The follow-up answer goes first: its foods, habits and preferred supplements.
    const answer = c.detail?.options.find((o) => o.value === answers[`detail_${c.key}`]?.values?.[0]);
    const first = new Set(answer?.supplements ?? []);
    const supplements = [...c.supplements.filter((sp) => first.has(sp.name)), ...c.supplements.filter((sp) => !first.has(sp.name))];
    const uniq = (xs: string[]) => [...new Set(xs)];
    return {
      key: c.key,
      area: area.key,
      areaName: area.name,
      title: c.title,
      label: c.label,
      ...(answer ? { detail: answer.summary } : {}),
      foods: uniq([...foodsForDiet(answer?.foods ?? [], diet), ...foodsForDiet(c.foods, diet)]),
      habits: uniq([...(answer?.habits ?? []), ...c.habits]),
      supplements: supplements.map((sp) => (alreadyTaking(sp.name, taking) ? { ...sp, taking: true } : sp)),
      ...(fromOther ? { fromOther: true } : {}),
      ingredients: c.ingredients
        .map((k) => {
          const ing = ingByKey.get(k);
          const link = area.ingredients.find((ai) => ai.key === k);
          if (!ing || !link) return null;
          return { key: k, name: ing.name, why: link.why, ...(ing.dose ? { dose: ing.dose } : {}), ...(ing.blend ? { blend: ing.blend } : {}), ...(ing.blendDose ? { blendDose: ing.blendDose } : {}), ...(ing.image ? { image: ing.image } : {}) };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null),
      ...(c.doctorNote ? { doctorNote: c.doctorNote } : {}),
    };
  };
  const picked = ranked.flatMap(({ area }) =>
    (answers[`concern_${area.key}`]?.values ?? []).map((v) => kb.concerns?.find((c) => c.key === v && c.area === area.key)).filter((c): c is NonNullable<typeof c> => Boolean(c)),
  );
  const otherText = answers.priorities_other?.text?.trim();
  const fromOther = otherText
    ? (opts.otherConcerns ?? [])
        .map((k) => kb.concerns?.find((c) => c.key === k))
        .filter((c): c is NonNullable<typeof c> => Boolean(c) && !picked.some((p) => p.key === c!.key))
        .slice(0, 2)
    : [];
  const resultConcerns = [...picked.map((c) => toResultConcern(c, false)), ...fromOther.map((c) => toResultConcern(c, true))].filter((c): c is ResultConcern => c !== null);
  const otherGoal = otherText && kb.concerns?.length ? { text: otherText, matched: fromOther.length > 0 || (opts.otherConcerns ?? []).some((k) => picked.some((p) => p.key === k)) } : undefined;


  // Ingredients that serve several focus areas at once: linked in the KB to two or
  // more of the chosen areas (whichever area the cards list them under).
  const commonIngredients: CommonIngredient[] =
    ranked.length < 2
      ? []
      : kb.ingredients
          .filter((ing) => supporting.has(ing.key))
          .map((ing) => {
            const links = ranked.filter((r) => r.area.ingredients.some((ai) => ai.key === ing.key));
            const weight = links.reduce((sum, r) => sum + (r.area.ingredients.find((ai) => ai.key === ing.key)?.weight ?? 0), 0);
            return { ing, areas: links.map((r) => r.area.name), weight };
          })
          .filter((x) => x.areas.length >= 2)
          .sort((a, b) => b.areas.length - a.areas.length || b.weight - a.weight)
          .slice(0, 6)
          .map(({ ing, areas }) => ({ key: ing.key, name: ing.name, ...(ing.dose ? { dose: ing.dose } : {}), ...(ing.image ? { image: ing.image } : {}), areas }));

  // Profile chart: only the chosen focus areas and the ones the answers also point to.
  const notedKeys = new Set(alsoNoted.map((n) => n.key));
  const profile = all
    .filter((x) => x.isPriority || notedKeys.has(x.area.key))
    .sort((x, y) => x.area.order - y.area.order)
    .map(({ area, fraction, isPriority }) => ({ key: area.key, name: area.name, match: Math.round(fraction * 100), shown: shownKeys.has(area.key), isPriority }));
  return {
    kbVersion: kb.version,
    name,
    profile,
    blends: buildBlends(kb, supporting),
    findings: buildFindings({ name, areas, safety, showProduct, gaps, wellness, body }),
    wellness,
    alsoNoted,
    ...(commonIngredients.length ? { commonIngredients } : {}),
    ...(resultConcerns.length ? { concerns: resultConcerns } : {}),
    ...(otherGoal ? { otherGoal } : {}),
    ...(body ? { body } : {}),
    nutrients,
    ...(gaps ? { gaps } : {}),
    summary: buildSummary(kb, answers),
    areas,
    safety,
    showProduct,
    coverage: { areaCount: areas.length, ingredientCount: supporting.size },
  };
}
