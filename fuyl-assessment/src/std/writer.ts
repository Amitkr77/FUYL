import "server-only";
import { env } from "@/lib/env";
import { AiUnavailable, groqJson } from "@/lib/groq";
import type { Facts } from "./facts";
import { OUTPUT_SCHEMA, systemPrompt } from "./prompt";
import { checkOutput, fallbackOutput, type CheckerResult, type Failure, type WriterOutput } from "./report";

/** Report Generator v1: one call, low temperature, 20 seconds, JSON only. */
const TIMEOUT_MS = 20_000;
const TEMPERATURE = 0.3;
/** "low": at "medium" the reasoning uses up the reply budget before any JSON is written. */
const REASONING = "low";
/**
 * The system prompt stays word for word; this short request only makes clear
 * that the word limits are ceilings. Without it the model squeezes every
 * field into a fragment ("Ananya's", "Good start, fix gaps").
 */
const USER_MESSAGE =
  "Write the OUTPUT JSON for this INPUT now. Write every text field as complete, natural sentences in plain Indian English (the headline may be one short phrase). The word limits are maximums: use most of each limit, never cut a sentence short, and never use symbols such as × or h for words.";

export interface Written {
  output: WriterOutput;
  llmOutput: unknown;
  failures: Failure[];
  result: CheckerResult;
  /** Why the whole report came from templates, if it did. */
  kind?: "timeout" | "unreadable" | "no_llm" | "error";
  model: string;
  ms: number;
}

/**
 * Steps 4–6: send the input package to the LLM, then run the checker. Any
 * failed field is replaced by its template; a timeout or unreadable reply
 * gives a report built entirely from templates. Never throws.
 */
export async function writeReport(f: Facts, opts: { allowLlm: boolean }): Promise<Written> {
  const started = Date.now();
  const { GROQ_API_KEY, STD_REPORT_MODEL, STD_MAX_TOKENS } = env();
  const templates = (kind: Written["kind"], failures: Failure[] = []): Written => ({
    output: fallbackOutput(f),
    llmOutput: null,
    failures: failures.map((x) => ({ ...x, model: STD_REPORT_MODEL })),
    result: "all_fallback",
    kind,
    model: kind === "no_llm" ? "templates" : STD_REPORT_MODEL,
    ms: Date.now() - started,
  });
  if (!GROQ_API_KEY || !opts.allowLlm) return templates("no_llm");

  try {
    const { data } = await groqJson(
      STD_REPORT_MODEL,
      {
        messages: [
          { role: "system", content: systemPrompt(f) },
          { role: "user", content: USER_MESSAGE },
        ],
        schemaName: "fuyl_wellness_report",
        schema: OUTPUT_SCHEMA,
        maxTokens: STD_MAX_TOKENS,
      },
      undefined,
      { timeoutMs: TIMEOUT_MS, temperature: TEMPERATURE, reasoningEffort: REASONING },
    );
    const checked = checkOutput(f, data);
    // Change list 2: every replaced field is logged with the rule, the field,
    // the exact word or number that failed, and the model.
    const failures = checked.failures.map((x) => ({ ...x, model: STD_REPORT_MODEL }));
    for (const x of failures) {
      console.warn(`[std-report] checker rule ${x.rule} · ${x.field} · failed on "${x.match ?? x.reason}" · ${x.model}`);
    }
    return {
      ...checked,
      failures,
      llmOutput: data,
      ...(checked.result === "all_fallback" ? { kind: "unreadable" as const } : {}),
      model: STD_REPORT_MODEL,
      ms: Date.now() - started,
    };
  } catch (err) {
    const kind = err instanceof AiUnavailable ? (err.kind === "timeout" ? "timeout" : err.kind === "bad-output" ? "unreadable" : "error") : "error";
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`[std-report] writer ${kind}: ${message}`);
    return templates(kind, [{ rule: 3, field: "*", text: "", reason: `${kind}: ${message.slice(0, 200)}` }]);
  }
}
