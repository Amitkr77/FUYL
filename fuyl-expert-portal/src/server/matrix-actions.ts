"use server";

import { revalidatePath } from "next/cache";
import { matrixProblems, PRACTICE_QUESTIONS, type ScoreMatrix } from "@/lib/score";
import type { ActionResult } from "./actions";
import { adminFor } from "./admin-session";
import { audit } from "./audit";
import { connectDB } from "./db";
import { SettingsModel } from "./models";
import { requestMeta } from "./rate-limit";
import { getMatrix, MATRIX_ID } from "./score-matrix";

/**
 * Save FUYL's score matrix. Only a super admin can, as it sets what new experts
 * are offered. Applications already scored keep the offer they got.
 */
export async function saveMatrix(input: Pick<ScoreMatrix, "questions" | "bands">): Promise<ActionResult> {
  const a = await adminFor("super_admin");
  if ("error" in a) return { ok: false, error: a.error };
  await connectDB();
  const current = await getMatrix();
  // The four questions are fixed; their answers' labels and points can change.
  const questions = PRACTICE_QUESTIONS.map((id) => {
    const q = input.questions.find((x) => x.id === id);
    const was = current.questions.find((x) => x.id === id)!;
    return {
      id,
      question: (q?.question ?? was.question).trim().slice(0, 140) || was.question,
      short: was.short,
      options: (q?.options ?? was.options).map((o) => ({ label: String(o.label ?? "").trim().slice(0, 80), points: Number(o.points) })),
    };
  });
  const bands = input.bands.map((b) => ({ min: Number(b.min), rate: Number(b.rate) })).sort((x, y) => x.min - y.min);
  const next: ScoreMatrix = { version: current.version + 1, questions, bands };
  const problems = matrixProblems(next);
  if (problems.length) return { ok: false, error: problems[0] };
  await SettingsModel.updateOne({ _id: MATRIX_ID }, { $set: { value: next, updatedAt: new Date(), updatedBy: a.id } }, { upsert: true });
  const { ip } = await requestMeta();
  await audit({ actor: a.id, action: "matrix.updated", object: MATRIX_ID, before: { version: current.version, questions: current.questions, bands: current.bands }, after: next, ip });
  revalidatePath("/admin/score-matrix");
  return { ok: true, message: `Saved as version ${next.version}. New offers use it; offers already made keep theirs.` };
}
