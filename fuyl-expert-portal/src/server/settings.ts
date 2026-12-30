import "server-only";
import { connection } from "next/server";
import { cache } from "react";
import type { Settings } from "@/lib/domain/types";
import { connectDB } from "./db";
import { SettingsModel } from "./models";

/** Defaults for the spec's open decisions; super admins change them in Admin → Settings. */
export const DEFAULT_SETTINGS: Settings = {
  holdHours: 4,
  confirmWithin: "4 working hours",
  attributionDays: 30,
  tdsPercent: 2,
  tdsThreshold: 20000,
  payoutDay: 5,
  supportEmail: "admin@fuyl.in",
  supportReplyWithin: "1 working day",
  shopifyAutoCodes: false,
  expertsSeeFeedbackComments: false,
};

async function load(): Promise<Settings> {
  await connectDB();
  const doc = await SettingsModel.findById("programme").lean();
  return { ...DEFAULT_SETTINGS, ...(doc?.value as Partial<Settings> | undefined) };
}

/** Programme settings, read once per request. Marks the render as per-request first, so pages can call it in parallel with other reads. */
export const getSettings = cache(async () => {
  await connection();
  return load();
});
/** Uncached, for scripts and background jobs. */
export const loadSettings = load;
