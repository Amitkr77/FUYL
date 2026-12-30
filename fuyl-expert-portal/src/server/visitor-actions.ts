"use server";

import { z } from "zod";
import type { ActionResult } from "./actions";
import { audit } from "./audit";
import { cleanTags } from "@/lib/feedback";
import { answerProposal, onFeedback } from "./consultations";
import { connectDB } from "./db";
import { RequestModel } from "./models";
import { rateLimitShared, requestMeta } from "./rate-limit";

/** The visitor's answer to a new time FUYL offered (link from WhatsApp/email). */
export async function answerProposalAction(token: string, accept: boolean): Promise<ActionResult> {
  const { ip } = await requestMeta();
  if (!(await rateLimitShared(`proposal:${ip}`, 20, 60 * 60_000)).ok) return { ok: false, error: "Too many tries. Please try again later." };
  if (typeof token !== "string" || token.length < 20 || token.length > 100) return { ok: false, error: "This link isn't valid." };
  const r = await answerProposal(token, accept);
  return r.ok ? { ok: true, message: r.message } : { ok: false, error: r.error ?? "Something went wrong." };
}

const feedbackSchema = z.object({
  rating: z.coerce.number().int().min(1, "Choose a rating.").max(5),
  comment: z.string().trim().max(1000),
});

/** One rating per completed consultation, from the link in the thank-you message. */
export async function submitFeedback(id: string, form: FormData): Promise<ActionResult> {
  const { ip } = await requestMeta();
  if (!(await rateLimitShared(`feedback:${ip}`, 20, 60 * 60_000)).ok) return { ok: false, error: "Too many tries. Please try again later." };
  const p = feedbackSchema.safeParse({ rating: form.get("rating"), comment: form.get("comment") ?? "" });
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the form." };
  const tags = cleanTags(form.getAll("tags"));
  await connectDB();
  const res = await RequestModel.updateOne(
    { _id: String(id), status: "completed", "feedback.at": { $exists: false } },
    { $set: { feedback: { rating: p.data.rating, comment: p.data.comment || undefined, tags: tags.length ? tags : undefined, at: new Date() } } },
  );
  if (!res.modifiedCount) return { ok: false, error: "Feedback for this call is already in, or the link isn't valid." };
  await audit({ actor: "visitor", action: "consultation.feedback", object: String(id), after: { rating: p.data.rating, tags } });
  await onFeedback(String(id)).catch((err) => console.error("[feedback] low-rating alert failed", err));
  return { ok: true, message: "Thank you!" };
}
