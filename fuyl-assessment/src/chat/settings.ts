import { z } from "zod";

/**
 * Assisted assessment (chat) settings, edited in /admin → Assisted assessment.
 * They apply to chats started after a save; a running chat keeps the snapshot
 * it started with.
 */
export const AssistedSettingsSchema = z
  .object({
    /** Show "Assisted assessment" on the welcome screen. */
    enabled: z.boolean(),
    /** Show the standard assessment (/assessment) on the welcome screen. */
    standardEnabled: z.boolean(),
    /** text — free text only; chips — free text plus tap-to-answer suggestions. */
    input: z.enum(["text", "chips"]),
    /**
     * builtin — no external AI; groq — Groq's API (GROQ_API_KEY); openrouter — OpenRouter (OPENROUTER_API_KEY).
     * The standard assessment's report writer also uses groq or openrouter (builtin leaves it on Groq).
     */
    provider: z.enum(["builtin", "groq", "openrouter"]),
    model: z
      .string()
      .trim()
      .regex(
        /^[A-Za-z0-9._/-]{1,80}$/,
        "Use the model id exactly as the provider lists it.",
      ),
    /** Max AI requests per UTC day (a spending cap). Above it, chats continue on built-in understanding. */
    dailyAiCap: z.number().int().min(0).max(1_000_000),
  })
  .refine((s) => s.enabled || s.standardEnabled, {
    message: "Keep at least one assessment on the welcome screen.",
    path: ["standardEnabled"],
  });

export type AssistedSettings = z.infer<typeof AssistedSettingsSchema>;

export const DEFAULT_ASSISTED_SETTINGS: AssistedSettings = {
  enabled: true,
  // Only the assisted assessment is offered until an admin turns the new standard one on.
  standardEnabled: false,
  input: "chips",
  provider: "groq",
  model: "openai/gpt-oss-120b",
  dailyAiCap: 900,
};
