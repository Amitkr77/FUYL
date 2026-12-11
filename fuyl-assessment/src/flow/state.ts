import {
  buildContext,
  evaluate,
  maxScores,
  nextStep,
  orderedQuestions,
  prune,
  remainingQuestions,
  renderForUser,
  renderQuestionByKey,
  validateAnswer,
  type Answer,
  type AnswerInput,
  type Answers,
  type Condition,
  type KnowledgeBase,
  type Question,
  type RenderedQuestion,
} from "@/engine";
import { buildHealthScore, hasHealthFacts } from "@/engine/healthScore";

/**
 * Pure session-flow logic shared by the API routes: applying an answer,
 * editing an earlier one, and building what the browser sees. The browser
 * only ever receives `ClientQuestion`s — scoring weights, flags, reasons and
 * branching rules stay on the server.
 */

export interface ClientOption {
  value: string;
  label: string;
  info?: string;
  exclusive?: boolean;
}

export interface ClientQuestion {
  key: string;
  block: string;
  type: "single" | "multi" | "number" | "text" | "grid";
  /** grid: the rows shown for this person. */
  rows?: { key: string; label: string; helper?: string; section?: string; sectionHelper?: string }[];
  display?: "tiles" | "select";
  prompt: string;
  why?: string;
  /** Where the question belongs ("Your priority · Gut health"). */
  tag?: string;
  /** multi: shown once more than `over` options are picked. */
  manyNote?: { over: number; text: string };
  /** Frontier only, for the priorities question: how many more questions picking each option adds (live time estimate). */
  adds?: Record<string, number>;
  helper?: string;
  placeholder?: string;
  options?: ClientOption[];
  maxSelect?: number;
  min?: number;
  max?: number;
  unit?: string;
  maxLength?: number;
  /** The other questions asked on the same screen (card), in order. */
  companions?: ClientCompanion[];
}

/** A question shown on the same card as the main one. */
export interface ClientCompanion extends Omit<ClientQuestion, "companions"> {
  /** Shown only while an earlier question on this card has one of these answers (e.g. state → country "in"). */
  onlyIf?: { key: string; in: string[] };
  /** Its current answer (when editing). */
  answer?: Answer;
}

export type View =
  | {
      kind: "question";
      question: ClientQuestion;
      answer?: Answer;
      /** Frontier only: questions answered so far and (estimated) still to come. */
      answered?: number;
      remaining?: number;
      /** Frontier only, after a few answers: the focus areas emerging so far ("Energy", "Sleep"). */
      preview?: string[];
      /** The four stages of the assessment and how far through each one the person is. */
      stages?: Stage[];
      /** Frontier only, after a few answers: the top emerging focus areas with their relative strength (0–1, top = 1). */
      profile?: { key: string; name: string; strength: number }[];
      /** Concern-based assessment: which parts of the report the answers so far have filled in (replaces `profile`). */
      report?: ReportSoFar;
      /** 0–1 overall progress estimate. */
      progress: number;
      /** Key to show when the user presses Back (undefined on the first question). */
      backKey?: string;
    }
  | { kind: "stopped"; title: string; message: string; backKey?: string }
  | { kind: "complete" };

export interface Stage {
  key: string;
  label: string;
  state: "done" | "current" | "todo";
  /** 0–1 through this stage (an estimate: later answers can add or skip questions). */
  fraction: number;
}

const STAGES: { key: string; label: string }[] = [
  { key: "about", label: "About you" },
  { key: "feel", label: "Your priorities" },
  { key: "lifestyle", label: "Health score" },
  { key: "safety", label: "Safety" },
];

/** Stages for knowledge bases from before the concern library. */
const LEGACY_STAGES: { key: string; label: string }[] = [
  { key: "about", label: "About you" },
  { key: "lifestyle", label: "Lifestyle" },
  { key: "feel", label: "How you feel" },
  { key: "safety", label: "Safety" },
];

/** Stage progress: answered vs still-to-come questions in each block. */
export function stagesFor(kb: KnowledgeBase, kept: Answers, currentBlock: string | undefined): Stage[] {
  const remaining = remainingQuestions(kb, kept);
  const blockOf = new Map(kb.questions.map((q) => [q.key, q.block]));
  const stages = kb.concerns?.length ? STAGES : LEGACY_STAGES;
  const cur = stages.findIndex((s) => s.key === currentBlock);
  return stages.map((s, i) => {
    const done = Object.keys(kept).filter((k) => blockOf.get(k) === s.key).length;
    const left = remaining.filter((q) => q.block === s.key).length;
    const state: Stage["state"] = cur < 0 ? "done" : i < cur ? "done" : i === cur ? "current" : "todo";
    const fraction = state === "done" ? 1 : state === "todo" ? 0 : done + left ? done / (done + left) : 0;
    return { key: s.key, label: s.label, state, fraction: Math.round(fraction * 100) / 100 };
  });
}

/** The report taking shape: what each part of it has from the answers so far. */
export interface ReportSoFar {
  /** Health-score parts (pillars) with an answer behind them, of 6. */
  score: { done: number; total: number };
  bmi: boolean;
  /** Each chosen priority, done once its concern question is answered. */
  priorities: { key: string; name: string; done: boolean }[];
  /** The safety questions are all answered. */
  safety: boolean;
}

export function reportSoFar(kb: KnowledgeBase, kept: Answers): ReportSoFar | undefined {
  if (!kb.concerns?.length) return undefined;
  const chosen = kept.priorities?.values ?? [];
  const safetyKeys = kb.questions.filter((q) => q.block === "safety").map((q) => q.key);
  const safetyLeft = remainingQuestions(kb, kept).some((q) => q.block === "safety");
  return {
    score: { done: hasHealthFacts(kept) ? (buildHealthScore(kept)?.pillars.length ?? 0) : 0, total: 6 },
    bmi: has(kept, "height") && has(kept, "weight"),
    priorities: chosen.map((k) =>
      k === "other"
        ? { key: k, name: "Your own goal", done: has(kept, "priorities_other") }
        : { key: k, name: kb.areas.find((a) => a.key === k)?.name ?? k, done: has(kept, `concern_${k}`) },
    ),
    safety: !safetyLeft && safetyKeys.some((k) => has(kept, k)),
  };
}

/** For a question with a "longer assessment" note: extra questions each option would add if picked. */
function addsPerOption(kb: KnowledgeBase, kept: Answers, q: Question): Record<string, number> | undefined {
  if (!q.manyNote || !q.options) return undefined;
  const base = remainingQuestions(kb, kept).length - 1; // without this question
  return Object.fromEntries(q.options.map((o) => [o.value, Math.max(0, remainingQuestions(kb, { ...kept, [q.key]: { values: [o.value] } }).length - base)]));
}

/** Answers before the profile panel shows anything (enough to be meaningful). */
const PROFILE_AFTER = 4;

/** Top emerging focus areas with strength relative to the strongest (so the panel reads as "forming"). */
export function emergingProfile(kb: KnowledgeBase, answers: Answers, limit = 3): { key: string; name: string; strength: number }[] {
  const ctx = buildContext(kb, answers);
  const max = maxScores(kb);
  const scored = kb.areas
    .map((a) => ({ key: a.key, name: a.name, f: max[a.key] ? (ctx.scores[a.key] ?? 0) / max[a.key] : 0 }))
    .filter((a) => a.f > 0)
    .sort((x, y) => y.f - x.f)
    .slice(0, limit);
  const top = scored[0]?.f ?? 1;
  return scored.map((a) => ({ key: a.key, name: a.name, strength: Math.round((a.f / top) * 100) / 100 }));
}

export interface FlowState {
  view: View;
  path: string[];
}

export function toClientQuestion(q: RenderedQuestion): ClientQuestion {
  return {
    key: q.key,
    block: q.block,
    type: q.type,
    prompt: q.prompt,
    why: q.why,
    ...(q.tag ? { tag: q.tag } : {}),
    ...(q.manyNote ? { manyNote: q.manyNote } : {}),
    helper: q.helper,
    placeholder: q.placeholder,
    options: q.options?.map((o) => ({ value: o.value, label: o.label, info: o.info, exclusive: o.exclusive || undefined })),
    rows: q.rows?.map((r) => ({ key: r.key, label: r.label, helper: r.helper, section: r.section, sectionHelper: r.sectionHelper })),
    display: q.display,
    maxSelect: q.maxSelect,
    min: q.min,
    max: q.max,
    unit: q.unit,
    maxLength: q.maxLength,
  };
}

/**
 * Own-property check. A plain `answers[key]` lookup would find inherited
 * members for keys like "__proto__", "constructor" or "toString" and treat
 * them as answered — so user-supplied keys are always checked this way.
 */
const has = (answers: Answers, key: string) => Object.prototype.hasOwnProperty.call(answers, key);
const isQuestion = (kb: KnowledgeBase, key: string) => kb.questions.some((q) => q.key === key);

/** Keep only answered keys, in answered order. */
const cleanPath = (path: string[], answers: Answers) => path.filter((k, i) => answers[k] && path.indexOf(k) === i);

/** Answers before the "so far…" preview appears (enough for it to mean something). */
const PREVIEW_AFTER = 6;

/** The top focus areas emerging from the answers so far, by share of each area's maximum. */
export function emergingAreas(kb: KnowledgeBase, answers: Answers, limit = 2): string[] {
  const ctx = buildContext(kb, answers);
  const max = maxScores(kb);
  return kb.areas
    .map((a) => ({ name: a.name, score: ctx.scores[a.key] ?? 0, fraction: max[a.key] ? (ctx.scores[a.key] ?? 0) / max[a.key] : 0 }))
    .filter((a) => a.score > 0)
    .sort((x, y) => y.fraction - x.fraction || y.score - x.score)
    .slice(0, limit)
    .map((a) => a.name);
}

/** The "Did you know?" line for an answer, if the chosen option has one. */
export function insightFor(kb: KnowledgeBase, key: string, answer: Answer | undefined): string | undefined {
  const q = kb.questions.find((x) => x.key === key);
  if (!q || !answer?.values) return undefined;
  return q.options?.find((o) => answer.values!.includes(o.value) && o.insight)?.insight;
}

/** A simple "answer X is one of …" clause on a question that's on the same card, if the condition has one. */
function cardClause(cond: Condition | undefined, onCard: Set<string>): { key: string; in: string[] } | undefined {
  if (!cond) return undefined;
  if ("answer" in cond && "in" in cond && onCard.has(cond.answer)) return { key: cond.answer, in: cond.in };
  if ("any" in cond) for (const c of cond.any) {
    const hit = cardClause(c, onCard);
    if (hit) return hit;
  }
  return undefined;
}

/**
 * The other questions on the lead question's screen: those visible now, plus
 * any whose condition depends on an earlier answer on the same card (shown
 * as soon as that answer is picked). Only questions after the lead, in order.
 */
function companionsFor(kb: KnowledgeBase, kept: Answers, lead: Question): ClientCompanion[] {
  if (!lead.screen) return [];
  const ctx = buildContext(kb, kept);
  const ordered = orderedQuestions(kb);
  const after = ordered.slice(ordered.findIndex((q) => q.key === lead.key) + 1).filter((q) => q.screen === lead.screen);
  const onCard = new Set([lead.key]);
  const out: ClientCompanion[] = [];
  for (const q of after) {
    const clause = cardClause(q.showIf, onCard);
    if (!clause && !evaluate(q.showIf, ctx)) continue;
    onCard.add(q.key);
    const { companions: _c, ...client } = toClientQuestion(renderForUser(kb, kept, q));
    void _c;
    out.push({ ...client, ...(clause ? { onlyIf: clause } : {}), ...(has(kept, q.key) ? { answer: kept[q.key] } : {}) });
  }
  return out;
}

/** A screen's lead: the first question on that card that's answered or visible (so Back to "weight" shows height + weight). */
function screenLead(kb: KnowledgeBase, kept: Answers, q: Question): Question {
  if (!q.screen) return q;
  const ctx = buildContext(kb, kept);
  return orderedQuestions(kb).find((x) => x.screen === q.screen && (has(kept, x.key) || evaluate(x.showIf, ctx))) ?? q;
}

const withCompanions = (kb: KnowledgeBase, kept: Answers, lead: Question, cq: ClientQuestion): ClientQuestion => {
  const companions = companionsFor(kb, kept, lead);
  return companions.length ? { ...cq, companions } : cq;
};

/** The view at the frontier — the next unanswered question, a stop, or completion. */
export function frontierView(kb: KnowledgeBase, answers: Answers, path: string[]): View {
  const step = nextStep(kb, answers);
  const backKey = path.at(-1);
  if (step.kind === "complete") return { kind: "complete" };
  if (step.kind === "stopped") return { kind: "stopped", title: step.rule.title, message: step.rule.message, backKey };
  const kept = prune(kb, answers);
  const lead = kb.questions.find((q) => q.key === step.question.key)!;
  const adds = addsPerOption(kb, kept, lead);
  const report = reportSoFar(kb, kept);
  return {
    kind: "question",
    question: withCompanions(kb, kept, lead, { ...toClientQuestion(step.question), ...(adds ? { adds } : {}) }),
    progress: step.progress,
    backKey,
    answered: step.answeredCount,
    remaining: step.remaining,
    preview: step.answeredCount >= PREVIEW_AFTER ? emergingAreas(kb, kept) : undefined,
    stages: stagesFor(kb, kept, step.question.block),
    ...(report ? { report } : { profile: step.answeredCount >= PROFILE_AFTER ? emergingProfile(kb, kept) : undefined }),
  };
}

/** View of an already-answered question (Back / Edit), pre-filled with its answer. */
export function questionView(kb: KnowledgeBase, answers: Answers, path: string[], key: string): View | null {
  const kept = prune(kb, answers);
  const frontier = nextStep(kb, kept);
  const isFrontier = frontier.kind === "question" && frontier.question.key === key;
  if (!isQuestion(kb, key)) return null;
  if (!has(kept, key) && !isFrontier) return null;
  if (isFrontier) return frontierView(kb, kept, path);

  // Questions on a shared card are shown (and edited) together, from the card's first question.
  const lead = screenLead(kb, kept, kb.questions.find((x) => x.key === key)!);
  if (lead.key !== key && has(kept, lead.key)) key = lead.key;
  const q = renderQuestionByKey(kb, kept, key);
  if (!q) return null;
  const idx = path.indexOf(key);
  const progress = frontier.kind === "question" ? frontier.progress : 1;
  return {
    kind: "question",
    question: withCompanions(kb, kept, lead.key === key ? lead : kb.questions.find((x) => x.key === key)!, toClientQuestion(q)),
    answer: kept[key],
    progress: Math.min(progress, path.length ? (idx + 1) / (path.length + 1) : 0),
    backKey: idx > 0 ? path[idx - 1] : undefined,
    stages: stagesFor(kb, kept, q.block),
  };
}

export type ApplyResult =
  | { ok: true; answers: Answers; path: string[]; state: FlowState }
  | { ok: false; error: string; status: number };

/**
 * Apply an answer to the frontier question or to an earlier answered one.
 * Afterwards the user moves forward ONE step: to the next already-answered
 * question in their path (so editing doesn't skip ahead), or to the frontier.
 */
export function applyAnswer(
  kb: KnowledgeBase,
  answers: Answers,
  path: string[],
  key: string,
  input: AnswerInput,
  opts: { allowVisible?: boolean } = {},
): ApplyResult {
  const question = kb.questions.find((q) => q.key === key);
  if (!question) return { ok: false, error: "This question isn't available right now.", status: 409 };
  const kept = prune(kb, answers);
  const frontier = nextStep(kb, kept);
  const isFrontier = frontier.kind === "question" && frontier.question.key === key;
  const isEdit = has(kept, key);
  // On a shared card, a question can be answered as soon as it's visible (e.g. a sleep follow-up when editing).
  const isVisible = Boolean(opts.allowVisible) && evaluate(question.showIf, buildContext(kb, kept));
  if (!isFrontier && !isEdit && !isVisible) return { ok: false, error: "This question isn't available right now.", status: 409 };

  // Grid questions must answer exactly the rows shown to this person.
  const requiredRows = question.type === "grid" ? (renderQuestionByKey(kb, kept, key)?.rows ?? []).map((r) => r.key) : undefined;
  const v = validateAnswer(question, input, { requiredRows });
  if (!v.ok) return { ok: false, error: v.error, status: 422 };

  const nextAnswers = prune(kb, { ...kept, [key]: v.answer });
  const nextPath = cleanPath(path.includes(key) ? path : [...path, key], nextAnswers);

  const idx = nextPath.indexOf(key);
  const followingKey = nextPath[idx + 1];
  const view =
    (followingKey && questionView(kb, nextAnswers, nextPath, followingKey)) || frontierView(kb, nextAnswers, nextPath);

  return { ok: true, answers: nextAnswers, path: nextPath, state: { view, path: nextPath } };
}

/**
 * Save every answer on one card, in order (e.g. country then state). The
 * first must be the card's lead question; the others must be on the same
 * card. Afterwards the user moves on from the card's last question.
 */
export function applyAnswers(kb: KnowledgeBase, answers: Answers, path: string[], items: { key: string; input: AnswerInput }[]): ApplyResult & { failedKey?: string } {
  if (!items.length) return { ok: false, error: "Nothing to save.", status: 400 };
  const lead = kb.questions.find((q) => q.key === items[0].key);
  if (items.length > 1 && (!lead?.screen || items.slice(1).some((i) => kb.questions.find((q) => q.key === i.key)?.screen !== lead.screen))) {
    return { ok: false, error: "These questions aren't on the same screen.", status: 400 };
  }
  let cur: ApplyResult = { ok: true, answers, path, state: { view: { kind: "complete" }, path } };
  for (const [n, item] of items.entries()) {
    const r = applyAnswer(kb, cur.ok ? cur.answers : answers, cur.ok ? cur.path : path, item.key, item.input, { allowVisible: n > 0 });
    if (!r.ok) return { ...r, failedKey: item.key };
    cur = r;
  }
  return cur;
}
