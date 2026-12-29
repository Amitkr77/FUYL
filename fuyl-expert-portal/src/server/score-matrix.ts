import "server-only";
import { DEFAULT_MATRIX, type ScoreMatrix } from "@/lib/score";
import { connectDB } from "./db";
import { SettingsModel } from "./models";

export const MATRIX_ID = "score-matrix";

/** FUYL's current score matrix (Admin → Score matrix), or the default until someone saves one. */
export async function getMatrix(): Promise<ScoreMatrix> {
  await connectDB();
  const doc = await SettingsModel.findById(MATRIX_ID).lean();
  const v = doc?.value as ScoreMatrix | undefined;
  return v?.questions?.length && v.bands?.length ? { ...v, updatedAt: doc?.updatedAt?.toISOString(), updatedBy: doc?.updatedBy } : DEFAULT_MATRIX;
}
