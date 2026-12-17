import { referencedQuestions, referencedSignals } from "./conditions";
import { nextStep, orderedQuestions, triggeredStop } from "./flow";
import type {
  Condition, Answer, Answers, KnowledgeBase, Question } from "./types";

export interface CheckIssue {
  severity: "error" | "warning";
  code: string;
  message: string;
  ref?: string;
}

/**
 * Static + simulated integrity checks for a knowledge base. Errors block
 * publishing in the admin; warnings are shown for review.
 */
export function checkKnowledgeBase(kb: KnowledgeBase): CheckIssue[] {
  const issues: CheckIssue[] = [];
  const err = (code: string, message: string, ref?: string) => issues.push({ severity: "error", code, message, ref });
  const warn = (code: string, message: string, ref?: string) => issues.push({ severity: "warning", code, message, ref });

  const qKeys = new Set<string>();
  const order = orderedQuestions(kb);
  const position = new Map(order.map((q, i) => [q.key, i]));
  const areaKeys = new Set(kb.areas.map((a) => a.key));
  const ingKeys = new Set(kb.ingredients.map((i) => i.key));
  const flagsRaised = new Set<string>();
  const areasRaised = new Set<string>();

  // ── Questions ──
  for (const q of kb.questions) {
    if (qKeys.has(q.key)) err("duplicate_question", `Duplicate question key "${q.key}".`, q.key);
    qKeys.add(q.key);

    if ((q.type === "single" || q.type === "multi") && (!q.options || q.options.length < 2)) {
      err("too_few_options", `"${q.key}" needs at least two options.`, q.key);
    }
    const vals = new Set<string>();
    for (const o of q.options ?? []) {
      if (vals.has(o.value)) err("duplicate_option", `"${q.key}" has duplicate option "${o.value}".`, q.key);
      vals.add(o.value);
      for (const e of o.effects ?? []) {
        if (!areaKeys.has(e.area)) err("unknown_area", `"${q.key}" → "${o.value}" scores unknown focus area "${e.area}".`, q.key);
        areasRaised.add(e.area);
      }
      (o.flags ?? []).forEach((f) => flagsRaised.add(f));
    }
    for (const b of q.bands ?? []) {
      for (const e of b.effects ?? []) {
        if (!areaKeys.has(e.area)) err("unknown_area", `"${q.key}" band scores unknown focus area "${e.area}".`, q.key);
        areasRaised.add(e.area);
      }
      (b.flags ?? []).forEach((f) => flagsRaised.add(f));
    }
    for (const k of q.keywordEffects ?? []) {
      for (const e of k.effects) {
        if (!areaKeys.has(e.area)) err("unknown_area", `"${q.key}" keyword map scores unknown focus area "${e.area}".`, q.key);
        areasRaised.add(e.area);
      }
    }
    for (const r of q.rows ?? []) {
      for (const e of Object.values(r.effects ?? {}).flat()) {
        if (!areaKeys.has(e.area)) err("unknown_area", `"${q.key}" row "${r.key}" scores unknown focus area "${e.area}".`, q.key);
        areasRaised.add(e.area);
      }
    }
    if (q.type === "multi" && q.maxSelect && q.maxSelect < 1) err("bad_max_select", `"${q.key}" maxSelect must be ≥ 1.`, q.key);
  }

  if (kb.questions.filter((q) => q.isPriorityQuestion).length > 1) err("multiple_priority", "Only one question can be the priorities question.");
  if (kb.questions.filter((q) => q.isNameQuestion).length > 1) err("multiple_name", "Only one question can be the name question.");

  // ── Conditions must reference earlier questions that exist ──
  for (const q of kb.questions) {
    for (const ref of [...referencedQuestions(q.showIf), ...(q.rows ?? []).flatMap((r) => [...referencedQuestions(r.showIf), ...(r.variants ?? []).flatMap((v) => [...referencedQuestions(v.when)])])]) {
      if (!qKeys.has(ref)) err("unknown_reference", `"${q.key}" depends on unknown question "${ref}".`, q.key);
      else if ((position.get(ref) ?? 0) >= (position.get(q.key) ?? 0)) {
        err("forward_reference", `"${q.key}" depends on "${ref}", which is asked later — move it earlier.`, q.key);
      }
    }
    const sig = referencedSignals(q.showIf);
    sig.flags.forEach((f) => !flagsRaised.has(f) && warn("unused_flag_ref", `"${q.key}" checks flag "${f}" that no answer raises.`, q.key));
    sig.areas.forEach((a) => !areaKeys.has(a) && err("unknown_area", `"${q.key}" checks unknown focus area "${a}".`, q.key));
  }

  // ── Focus areas ──
  for (const a of kb.areas) {
    if (a.ingredients.length === 0) err("area_no_ingredients", `Focus area "${a.name}" has no ingredients.`, a.key);
    for (const i of a.ingredients) {
      if (!ingKeys.has(i.key)) err("unknown_ingredient", `Focus area "${a.name}" links unknown ingredient "${i.key}".`, a.key);
      if (!i.why.trim()) warn("missing_why", `Focus area "${a.name}" → "${i.key}" has no explanation.`, a.key);
    }
    if (!areasRaised.has(a.key)) err("unreachable_area", `No answer ever scores focus area "${a.name}".`, a.key);
  }

  // ── Safety rules ──
  for (const r of kb.safetyRules) {
    for (const k of r.ingredientKeys) if (!ingKeys.has(k)) err("unknown_ingredient", `Safety rule "${r.key}" names unknown ingredient "${k}".`, r.key);
    for (const ref of referencedQuestions(r.when)) if (!qKeys.has(ref)) err("unknown_reference", `Safety rule "${r.key}" depends on unknown question "${ref}".`, r.key);
    referencedSignals(r.when).flags.forEach(
      (f) => !flagsRaised.has(f) && err("unreachable_rule", `Safety rule "${r.key}" checks flag "${f}" that no answer raises.`, r.key),
    );
  }

  // ── Simulation: reachability + path length ──
  const reached = simulateReachable(kb);
  for (const q of kb.questions) if (!reached.seen.has(q.key)) err("unreachable_question", `Question "${q.key}" can never be reached.`, q.key);
  if (reached.maxLength > kb.settings.questionCap + kb.questions.filter((q) => q.tier === "core").length) {
    warn("long_path", `Longest path is ${reached.maxLength} questions.`);
  }

  return issues;
}

/**
 * Coverage walks: find every question that can be shown, and the longest
 * path, without exploring the full combinatorial answer space.
 *
 * Two baseline walks (always pick the first / the last sample answer that
 * doesn't trigger a stop rule), then — for every sample answer of every
 * question — the same two walks with just that one answer forced. Branches
 * that open on a single answer (the common case: "diet = vegan", "age ≥ 40",
 * "activity = intense") are therefore always explored, in ~2 × (total
 * options) walks.
 */
export function simulateReachable(input: KnowledgeBase): { seen: Set<string>; maxLength: number } {
  // Gap-driven questions count as reachable: walk with that setting on.
  const kb: KnowledgeBase = { ...input, settings: { ...input.settings, gapQuestions: true } };
  const seen = new Set<string>();
  let maxLength = 0;
  const referenced = referencedValues(kb);
  const samples = new Map(kb.questions.map((q) => [q.key, sampleAnswers(q, referenced.get(q.key))]));

  /**
   * One walk. `start` resumes from a recorded point (answers so far); `trail`
   * records the answers before each step, so forced walks can reuse the start
   * of their base walk (they're identical until the forced question).
   */
  const walk = (base: "first" | "last", forced?: { key: string; answer: Answer }, start: Answers = {}, trail?: { key: string; before: Answers }[]) => {
    const answers: Answers = { ...start };
    for (let i = 0; i < kb.questions.length + 1; i++) {
      // Walks only ever answer the currently visible question, so answers are already pruned.
      const step = nextStep(kb, answers, { alreadyPruned: true });
      if (step.kind !== "question") break;
      const key = step.question.key;
      seen.add(key);
      trail?.push({ key, before: { ...answers } });
      if (forced && forced.key === key) {
        answers[key] = forced.answer;
        continue;
      }
      const options = samples.get(key) ?? [];
      const ordered = base === "first" ? options : [...options].reverse();
      // Prefer an answer that keeps the walk going (doesn't trigger a stop rule).
      answers[key] = ordered.find((a) => !triggeredStop(kb, { ...answers, [key]: a })) ?? ordered[0];
    }
    maxLength = Math.max(maxLength, Object.keys(answers).length);
  };

  // Forcing each answer only matters for questions whose answer something can see
  // (a condition on it, a flag, or — when any condition reads scores — its effects).
  const seenBy = conditionInputs(kb);
  const matters = (q: KnowledgeBase["questions"][number]) => {
    if (q.type === "grid" || seenBy.keys.has(q.key)) return true;
    const json = JSON.stringify([q.options ?? [], q.bands ?? []]);
    return json.includes('"flags"') || (seenBy.scores && json.includes('"effects"'));
  };
  const forcedQuestions = kb.questions.filter(matters);

  for (const base of ["first", "last"] as const) {
    const trail: { key: string; before: Answers }[] = [];
    walk(base, undefined, {}, trail);
    for (const q of forcedQuestions) {
      // A forced walk matches its base walk until the forced question; if the base walk
      // never reaches that question, forcing it changes nothing.
      const at = trail.find((t) => t.key === q.key);
      if (!at) continue;
      for (const answer of samples.get(q.key) ?? []) walk(base, { key: q.key, answer }, at.before);
    }
  }
  return { seen, maxLength };
}

/** Question keys any condition reads, and whether any condition reads focus-area scores or nutrient gaps. */
function conditionInputs(kb: KnowledgeBase): { keys: Set<string>; scores: boolean } {
  const keys = new Set<string>();
  let scores = false;
  const visit = (c: Condition | undefined) => {
    if (!c) return;
    if ("all" in c) c.all.forEach(visit);
    else if ("any" in c) c.any.forEach(visit);
    else if ("not" in c) visit(c.not);
    else if ("answer" in c) keys.add(c.answer);
    else if ("answered" in c) keys.add(c.answered);
    else if ("number" in c) keys.add(c.number);
    else if ("score" in c || "gap" in c) scores = true;
  };
  for (const q of kb.questions) {
    visit(q.showIf);
    q.rows?.forEach((r) => {
      visit(r.showIf);
      r.variants?.forEach((v) => visit(v.when));
    });
  }
  kb.safetyRules.forEach((r) => visit(r.when));
  for (const a of kb.areas) a.conditionalTips?.forEach((t) => visit(t.when));
  return { keys, scores };
}

/** Option values each question's answers are tested against in any condition (they're the ones that change the path). */
function referencedValues(kb: KnowledgeBase): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  const visit = (c: Condition | undefined) => {
    if (!c) return;
    if ("all" in c) c.all.forEach(visit);
    else if ("any" in c) c.any.forEach(visit);
    else if ("not" in c) visit(c.not);
    else if ("answer" in c) {
      const set = out.get(c.answer) ?? new Set<string>();
      ("in" in c ? c.in : c.notIn).forEach((v) => set.add(v));
      out.set(c.answer, set);
    }
  };
  for (const q of kb.questions) {
    visit(q.showIf);
    q.rows?.forEach((r) => {
      visit(r.showIf);
      r.variants?.forEach((v) => visit(v.when));
    });
  }
  kb.safetyRules.forEach((r) => visit(r.when));
  return out;
}

/** Long lists (country, state): only the first, the last and any option a condition looks at — the rest behave identically. */
const LONG_LIST = 12;

function sampleAnswers(q: Question, referenced?: Set<string>) {
  switch (q.type) {
    case "text":
      return [{ text: "Sam" }];
    case "number": {
      const points = new Set<number>();
      for (const b of q.bands ?? []) {
        if (b.min !== undefined) points.add(b.min);
        if (b.max !== undefined) points.add(b.max);
      }
      if (points.size === 0) points.add(q.min ?? 30);
      return [...points].map((n) => ({ number: n }));
    }
    case "single": {
      const opts = q.options ?? [];
      const picked = opts.length > LONG_LIST ? opts.filter((o, i) => i === 0 || i === opts.length - 1 || referenced?.has(o.value)) : opts;
      return picked.map((o) => ({ values: [o.value] }));
    }
    case "grid":
      return (q.options ?? []).map((o) => ({ grid: Object.fromEntries((q.rows ?? []).map((r) => [r.key, o.value])) }));
    case "multi": {
      const opts = q.options ?? [];
      const singles = opts.map((o) => ({ values: [o.value] }));
      const combo = opts.filter((o) => !o.exclusive).slice(0, q.maxSelect ?? opts.length).map((o) => o.value);
      return combo.length > 1 ? [...singles, { values: combo }] : singles;
    }
  }
}
