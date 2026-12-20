import "server-only";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { env } from "@/lib/env";
import { AppSetting } from "@/models/admin";

/**
 * Report writer AI settings, edited in /admin → AI settings. The standard
 * assessment's report writer uses this provider and model; above the daily
 * report cap (STD_DAILY_REPORT_CAP) or without the provider's key, reports
 * use the templates.
 */
export const AiSettingsSchema = z.object({
  /** openrouter — OpenRouter (OPENROUTER_API_KEY); groq — Groq's API (GROQ_API_KEY). */
  provider: z.enum(["openrouter", "groq"]),
  model: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9._/:-]{1,80}$/, "Use the model id exactly as the provider lists it."),
});
export type AiSettings = z.infer<typeof AiSettingsSchema>;

const KEY = "ai";
/** Where the provider was stored before (Admin → Assisted assessment); read once if KEY isn't saved yet. */
const OLD_KEY = "assisted";
const TTL_MS = 15_000;
const g = globalThis as unknown as { __fuylAi?: { at: number; value: AiSettings } | null };

export const defaultAiSettings = (): AiSettings => ({ provider: "openrouter", model: env().STD_REPORT_MODEL });

/** Current settings, cached for a few seconds. */
export async function getAiSettings(): Promise<AiSettings> {
  const c = g.__fuylAi;
  if (c && Date.now() - c.at < TTL_MS) return c.value;
  await connectDB();
  const doc = (await AppSetting.findById(KEY).lean()) ?? (await AppSetting.findById(OLD_KEY).lean());
  const stored = (doc?.value ?? {}) as Partial<Record<string, unknown>>;
  const parsed = AiSettingsSchema.safeParse({
    ...defaultAiSettings(),
    ...(stored.provider === "groq" || stored.provider === "openrouter" ? { provider: stored.provider } : {}),
    ...(typeof stored.model === "string" ? { model: stored.model } : {}),
  });
  const value = parsed.success ? parsed.data : defaultAiSettings();
  g.__fuylAi = { at: Date.now(), value };
  return value;
}

export async function saveAiSettings(value: AiSettings, by: string) {
  await connectDB();
  await AppSetting.updateOne({ _id: KEY }, { $set: { value, updatedBy: by } }, { upsert: true });
  g.__fuylAi = null;
}
