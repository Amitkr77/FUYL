import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The AI client sends the agreed request to each provider:
 * OpenRouter — ZDR hosts only, fastest first, only hosts that honour strict
 * JSON, short hidden reasoning, max_tokens; Groq — unchanged.
 */

const original = { ...process.env };
const base = { MONGODB_URI: "mongodb://x", SESSION_SECRET: "s".repeat(40), GROQ_API_KEY: "gk", OPENROUTER_API_KEY: "ok" };
const req = {
  messages: [{ role: "system" as const, content: "sys" }, { role: "user" as const, content: "go" }],
  schemaName: "out",
  schema: { type: "object", properties: { a: { type: "string" } }, required: ["a"], additionalProperties: false },
  maxTokens: 8000,
};

function reply(body: unknown, status = 200) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}
const sent = (m: ReturnType<typeof reply>) => {
  const [url, init] = m.mock.calls[0] as unknown as [string, RequestInit];
  return { url, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) };
};

beforeEach(() => {
  vi.resetModules();
  process.env = { ...original, ...base };
});
afterEach(() => {
  process.env = { ...original };
  vi.unstubAllGlobals();
});

describe("OpenRouter request", () => {
  it("routes to zero-data-retention hosts, fastest first, strict JSON, hidden low reasoning", async () => {
    const m = reply({
      provider: "DeepInfra",
      choices: [{ message: { content: '{"a":"hi"}' } }],
      usage: { prompt_tokens: 3500, completion_tokens: 4800, cost: 0.00094 },
    });
    const { llmJson } = await import("@/lib/llm");
    const out = await llmJson("openrouter", "openai/gpt-oss-120b", req, undefined, { temperature: 0.3, reasoningEffort: "low" });

    const { url, headers, body } = sent(m);
    expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(headers.authorization).toBe("Bearer ok");
    expect(body.provider).toEqual({ zdr: true, sort: "throughput", require_parameters: true });
    expect(body.reasoning).toEqual({ effort: "low", exclude: true });
    expect(body.response_format).toMatchObject({ type: "json_schema", json_schema: { name: "out", strict: true } });
    expect(body.max_tokens).toBe(8000);
    expect(body.temperature).toBe(0.3);
    // Groq-only fields are not sent.
    expect(body).not.toHaveProperty("reasoning_effort");
    expect(body).not.toHaveProperty("include_reasoning");
    expect(body).not.toHaveProperty("max_completion_tokens");
    expect(body).not.toHaveProperty("usage");

    expect(out.data).toEqual({ a: "hi" });
    expect(out.usage).toEqual({ promptTokens: 3500, completionTokens: 4800, costUsd: 0.00094, host: "DeepInfra" });
  });

  it("treats an error inside a 200 reply as unavailable", async () => {
    reply({ error: { message: "No endpoints found matching your data policy", code: 404 } });
    const { llmJson, AiUnavailable } = await import("@/lib/llm");
    await expect(llmJson("openrouter", "openai/gpt-oss-120b", req)).rejects.toBeInstanceOf(AiUnavailable);
  });

  it("is unavailable without OPENROUTER_API_KEY", async () => {
    process.env = { ...original, ...base, OPENROUTER_API_KEY: "" };
    const { llmJson, hasProviderKey } = await import("@/lib/llm");
    expect(hasProviderKey("openrouter")).toBe(false);
    expect(hasProviderKey("groq")).toBe(true);
    await expect(llmJson("openrouter", "openai/gpt-oss-120b", req)).rejects.toMatchObject({ kind: "no-key" });
  });
});

describe("Groq request (unchanged)", () => {
  it("keeps Groq's own fields", async () => {
    const m = reply({ choices: [{ message: { content: '{"a":"x"}' } }], usage: { prompt_tokens: 10, completion_tokens: 5 } });
    const { llmJson } = await import("@/lib/llm");
    const out = await llmJson("groq", "openai/gpt-oss-120b", req);
    const { url, body } = sent(m);
    expect(url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect(body).toMatchObject({ reasoning_effort: "low", include_reasoning: false, max_completion_tokens: 8000, temperature: 0.4 });
    expect(body).not.toHaveProperty("provider");
    expect(body).not.toHaveProperty("reasoning");
    expect(out.usage).toEqual({ promptTokens: 10, completionTokens: 5 });
  });
});
