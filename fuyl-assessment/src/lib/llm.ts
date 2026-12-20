import "server-only";
import type { AiPort, AiRequest } from "@/chat/ai";
import { env } from "@/lib/env";

/**
 * Chat-completions client for the AI providers (both OpenAI-compatible).
 * Returns parsed JSON or throws AiUnavailable — callers treat any throw as
 * "AI unavailable" and fall back (chat: built-in understanding; report:
 * templates), so users never see a provider error.
 *
 * - groq: Groq's API (GROQ_API_KEY).
 * - openrouter: OpenRouter (OPENROUTER_API_KEY). Every request is routed only
 *   to zero-data-retention hosts that support strict JSON output, fastest
 *   first. OpenRouter reports the cost of each request, which is recorded.
 *
 * Models that support strict JSON-schema output (gpt-oss, qwen) get it;
 * others get JSON-object mode with the schema described in the prompt.
 */

export type AiProvider = "groq" | "openrouter";

export class AiUnavailable extends Error {
  constructor(
    public kind: "no-key" | "rate-limit" | "timeout" | "http" | "bad-output",
    message: string,
    public retryAfter?: number,
  ) {
    super(message);
    this.name = "AiUnavailable";
  }
}

const STRICT_MODELS = /gpt-oss|qwen|muse-spark/i;
const TIMEOUT_MS = 12_000;
const NAMES: Record<AiProvider, string> = { groq: "Groq", openrouter: "OpenRouter" };

export interface LlmUsage {
  promptTokens: number;
  completionTokens: number;
  /** US dollars, as reported by the provider (OpenRouter only). */
  costUsd?: number;
  /** The host that served the request (OpenRouter only), e.g. "DeepInfra". */
  host?: string;
}

/** Whether the server has a key for this provider. */
export function hasProviderKey(provider: AiProvider): boolean {
  const e = env();
  return Boolean(provider === "openrouter" ? e.OPENROUTER_API_KEY : e.GROQ_API_KEY);
}

function endpoint(provider: AiProvider): { url: string; key: string | undefined } {
  const e = env();
  return provider === "openrouter"
    ? { url: e.OPENROUTER_BASE_URL, key: e.OPENROUTER_API_KEY }
    : { url: e.GROQ_BASE_URL, key: e.GROQ_API_KEY };
}

export async function llmJson(
  provider: AiProvider,
  model: string,
  req: AiRequest,
  signal?: AbortSignal,
  opts: { timeoutMs?: number; temperature?: number; reasoningEffort?: "low" | "medium" | "high" } = {},
): Promise<{ data: unknown; usage: LlmUsage }> {
  const name = NAMES[provider];
  const { url, key } = endpoint(provider);
  if (!key) throw new AiUnavailable("no-key", `${name} API key is not set`);

  const strict = STRICT_MODELS.test(model);
  const messages = strict
    ? req.messages
    : [
        ...req.messages.slice(0, 1).map((m) => ({ ...m, content: `${m.content}\n\nJSON schema to follow exactly:\n${JSON.stringify(req.schema)}` })),
        ...req.messages.slice(1),
      ];

  const body: Record<string, unknown> = {
    model,
    messages,
    temperature: opts.temperature ?? 0.4,
    response_format: strict
      ? { type: "json_schema", json_schema: { name: req.schemaName, strict: true, schema: req.schema } }
      : { type: "json_object" },
  };
  const reasoning = /gpt-oss/i.test(model);
  if (provider === "openrouter") {
    body.max_tokens = req.maxTokens;
    // Health answers: zero-data-retention hosts only; only hosts that honour
    // response_format; fastest first (the chat waits 12 s, the report 20 s).
    body.provider = { zdr: true, sort: "throughput", require_parameters: true };
    // Short reasoning (at "medium" it uses up the reply budget), not returned.
    if (reasoning) body.reasoning = { effort: opts.reasoningEffort ?? "low", exclude: true };
  } else {
    body.max_completion_tokens = req.maxTokens;
    if (reasoning) {
      body.reasoning_effort = opts.reasoningEffort ?? "low";
      body.include_reasoning = false;
    }
  }

  const timeout = AbortSignal.timeout(opts.timeoutMs ?? TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${url.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      cache: "no-store",
    });
  } catch (err) {
    const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    throw new AiUnavailable(timedOut ? "timeout" : "http", timedOut ? `${name} request timed out` : `${name} request failed: ${String(err)}`);
  }

  if (res.status === 429) {
    throw new AiUnavailable("rate-limit", `${name} rate limit reached`, Number(res.headers.get("retry-after")) || undefined);
  }
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 300);
    throw new AiUnavailable("http", `${name} HTTP ${res.status}: ${detail}`);
  }

  const payload = (await res.json().catch(() => null)) as {
    provider?: string;
    error?: { message?: string; code?: number | string };
    choices?: { message?: { content?: string }; error?: { message?: string } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
  } | null;
  // OpenRouter can answer 200 with an error from the host in the body.
  const upstream = payload?.error?.message ?? payload?.choices?.[0]?.error?.message;
  if (upstream) throw new AiUnavailable("http", `${name} error: ${upstream.slice(0, 300)}`);
  const content = payload?.choices?.[0]?.message?.content;
  if (!content) throw new AiUnavailable("bad-output", `${name} returned no content`);
  let data: unknown;
  try {
    data = JSON.parse(content.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    throw new AiUnavailable("bad-output", `${name} returned invalid JSON`);
  }
  return {
    data,
    usage: {
      promptTokens: payload?.usage?.prompt_tokens ?? 0,
      completionTokens: payload?.usage?.completion_tokens ?? 0,
      ...(typeof payload?.usage?.cost === "number" ? { costUsd: payload.usage.cost } : {}),
      ...(payload?.provider ? { host: payload.provider } : {}),
    },
  };
}

/**
 * An AiPort bound to a provider and model that also enforces the daily cap
 * and records usage. `reserve` returns false when the cap is used up (→ fallback).
 */
export function llmPort(
  provider: AiProvider,
  model: string,
  hooks: {
    reserve: () => Promise<boolean>;
    record: (u: { failure?: boolean; promptTokens?: number; completionTokens?: number; costUsd?: number }) => Promise<void>;
  },
): AiPort {
  return {
    async json(req) {
      if (!(await hooks.reserve())) throw new AiUnavailable("rate-limit", "Daily AI cap reached");
      try {
        const { data, usage } = await llmJson(provider, model, req);
        await hooks.record(usage).catch(() => {});
        return data;
      } catch (err) {
        await hooks.record({ failure: true }).catch(() => {});
        if (err instanceof AiUnavailable && err.kind !== "rate-limit") console.warn(`[ai] ${provider} ${err.kind}: ${err.message}`);
        throw err;
      }
    },
  };
}
