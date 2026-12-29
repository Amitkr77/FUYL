import "server-only";
import { DEFAULT_FAQ } from "@/lib/guide";
import type { GuideAudience, GuideItem } from "@/lib/domain/types";
import { newId } from "./crypto";
import { connectDB } from "./db";
import { GuideItemModel, SettingsModel } from "./models";
import { plainAll } from "./serialize";

const SEEDED = "guide-seeded";

/** The starting questions go in once, so the FUYL team can edit or remove them; deleting them all doesn't bring them back. */
async function ensureDefaults() {
  const seeded = await SettingsModel.findById(SEEDED).lean();
  if (seeded) return;
  const claimed = await SettingsModel.updateOne({ _id: SEEDED }, { $setOnInsert: { value: { at: new Date() } } }, { upsert: true });
  if (!claimed.upsertedCount) return;
  await GuideItemModel.insertMany(DEFAULT_FAQ.map((f, i) => ({ _id: newId("gde"), kind: "faq", title: f.title, body: f.body, audience: "all", order: 100 + i, live: true })));
}

/** Everything, for the admin page. */
export async function allGuideItems(): Promise<GuideItem[]> {
  await connectDB();
  await ensureDefaults();
  return plainAll<GuideItem>(await GuideItemModel.find().sort({ order: 1, createdAt: 1 }).lean());
}

/** What one expert sees: live items for everyone or for their stage. */
export async function guideFor(stage: Exclude<GuideAudience, "all">): Promise<GuideItem[]> {
  await connectDB();
  await ensureDefaults();
  return plainAll<GuideItem>(await GuideItemModel.find({ live: true, audience: { $in: ["all", stage] } }).sort({ order: 1, createdAt: 1 }).lean());
}
