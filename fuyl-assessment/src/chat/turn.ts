import {
  nextStep,
  prune,
  renderForUser,
  type Answer,
  type AnswerInput,
  type Answers,
  type KnowledgeBase,
  type Question,
} from "@/engine";
import { matchableAreas } from "@/engine/scoring";
import { applyAnswer, type FlowState } from "@/flow/state";
import { aiInputFor, assistRequest, parseAssist, type AiPort } from "./ai";
import { URGENT_REPLY, cleanAiText, clarifyText, isUrgent } from "./script";
import { understand } from "./understand";

/**
 * Assisted assessment: understand a free-text answer to the question on
 * screen. Same cards and flow as the standard assessment — this only turns
 * "honestly barely 5 or 6 hrs" into the "5–6 hours" option.
 *
 * Whatever the AI says, answers only enter through the engine's validation,
 * safety stops come from the engine's rules, and AI failures (rate limit,
 * timeout, bad JSON) fall back to the built-in understanding for that answer.
 */

export interface AssistContext {
  kb: KnowledgeBase;
  /** null → built-in understanding only. */
  ai: AiPort | null;
  answers: Answers;
  path: string[];
}

export type AssistResult =
  | {
      ok: true;
      answers: Answers;
      path: string[];
      state: FlowState;
      /** A short warm reaction (AI) — may be empty. */
      ack: string;
      /** What was understood, for the confirmation line: "Sleep: 5–6 hours". */
      understood: string[];
      via: "ai" | "builtin";
      aiFailed: boolean;
    }
  | { ok: false; status?: number; clarify: string; via: "ai" | "builtin" | "guard"; aiFailed: boolean };

const has = (a: Answers, k: string) => Object.prototype.hasOwnProperty.call(a, k);

/** "5–6 hours", "Energy, Sleep", "31 years" — an answer in the words the user sees. */
export function answerLabel(q: Question, a: Answer): string {
  if (q.type === "text") return a.text ?? "";
  if (a.values) return a.values.map((v) => q.options?.find((o) => o.value === v)?.label ?? v).join(", ");
  if (a.number !== undefined) return `${a.number}${q.unit ? ` ${q.unit}` : ""}`;
  return a.text ?? "";
}

export async function assistTurn(ctx: AssistContext, key: string, text: string): Promise<AssistResult> {
  const { kb } = ctx;
  const answers = prune(kb, ctx.answers);
  const q = kb.questions.find((x) => x.key === key);
  const frontier = nextStep(kb, answers);
  const isFrontier = frontier.kind === "question" && frontier.question.key === key;
  if (!q || (!isFrontier && !has(answers, key))) {
    return { ok: false, status: 409, clarify: "This question isn't available right now.", via: "builtin", aiFailed: false };
  }
  if (isUrgent(text)) return { ok: false, clarify: URGENT_REPLY, via: "guard", aiFailed: false };

  const rendered = renderForUser(kb, answers, q);
  // Evidence only: the model answers just this question — later questions are
  // always asked, so nothing in the report rests on an inferred answer. A goal
  // in the person's own words is also matched to the closest focus areas.
  const areas = q.type === "text" ? matchableAreas(q).map((e) => ({ value: e.area, label: kb.areas.find((a) => a.key === e.area)?.name ?? e.area })) : [];

  let input: AnswerInput | null = null;
  let ack = "";
  let clarify: string | null = null;
  let via: "ai" | "builtin" = "builtin";
  let aiFailed = false;

  if (ctx.ai) {
    try {
      const out = parseAssist(await ctx.ai.json(assistRequest(rendered, text, areas)));
      if (!out) throw new Error("bad AI output");
      via = "ai";
      if (out.action === "answer") {
        input = aiInputFor(q, out);
        ack = cleanAiText(out.ack, 120);
      } else {
        clarify = cleanAiText(out.message, 300) || clarifyText(rendered);
      }
    } catch {
      aiFailed = true;
    }
  }

  if (!ctx.ai || aiFailed) {
    via = "builtin";
    const u = understand(q, text);
    if (u.ok) input = u.input;
    else clarify = clarifyText(rendered, u.reason, u.max);
  }

  if (input) {
    const r = applyAnswer(kb, answers, ctx.path, key, input);
    if (r.ok) {
      const a = r.answers[key];
      // "my knees hurt → Bone & Joint Health": the match is shown, and Back changes it.
      const matched = q.type === "text" && a.values?.length ? ` → ${a.values.map((v) => areas.find((x) => x.value === v)?.label ?? v).join(", ")}` : "";
      const understood = [answerLabel(q, a) + matched];
      return { ok: true, answers: r.answers, path: r.path, state: r.state, ack, understood, via, aiFailed };
    }
    clarify = q.type === "number" ? r.error : `${r.error} ${clarifyText(rendered)}`;
  }

  return { ok: false, clarify: clarify ?? clarifyText(rendered), via, aiFailed };
}
