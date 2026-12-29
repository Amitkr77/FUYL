"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { planProducts } from "@/lib/commission";
import type { CommissionPlan, Expert, Practice, ProductTerms } from "@/lib/domain/types";
import { PRACTICE_QUESTIONS, scorePractice, type PracticeAnswers } from "@/lib/score";
import type { ActionResult } from "./actions";
import { audit } from "./audit";
import { newId } from "./crypto";
import { connectDB } from "./db";
import { refreshProposedCode } from "./expert-codes";
import { ExpertModel, PlanModel } from "./models";
import { legacyFields } from "./plan-input";
import { standardPlan } from "./queries";
import { requestMeta } from "./rate-limit";
import { getMatrix } from "./score-matrix";
import { plain } from "./serialize";
import { requireExpert } from "./session";

/**
 * The offer flow: "About your practice" → a score from FUYL's matrix → an
 * offer at that rate per box, on a plan for this expert only. The expert
 * accepts it, or suggests changes for FUYL to review with the application.
 */

const UNACCEPT = { $unset: { agreementVersion: 1, agreementAcceptedAt: 1, planTerms: 1, acceptedPlan: 1 } };
const LOCKED = "Your profile is with FUYL for review. You can edit it again if FUYL asks for changes.";

const done = (message?: string): ActionResult => {
  revalidatePath("/", "layout");
  return { ok: true, message };
};

async function offerExpert(): Promise<Expert | { error: string }> {
  const e = await requireExpert();
  if (!(e.status === "draft" || e.status === "changes_requested")) return { error: LOCKED };
  if (!e.offerFlow) return { error: "Your application keeps the terms you started with." };
  return e;
}

async function ownPlan(e: Expert): Promise<CommissionPlan | null> {
  if (!e.commissionPlanId) return null;
  const p = await PlanModel.findById(e.commissionPlanId).lean();
  const plan = p ? plain<CommissionPlan>(p) : null;
  return plan?.customFor === e.id ? plan : null;
}

/** FUYL Complete+ on the standard's rules (repeat orders, code), at a flat rate per box. */
function completeAt(std: CommissionPlan | null, feeType: "flat" | "percent", rate: number): ProductTerms {
  const base = std ? planProducts(std).find((p) => p.product === "complete") : undefined;
  return { product: "complete", feeType, own: rate, fuylLead: rate, repeat: base?.repeat ?? { kind: "same" }, codeRequired: base?.codeRequired ?? true };
}

/** The standard's products, with FUYL Complete+ replaced. Products FUYL switched off on the standard stay off. */
function productsWith(std: CommissionPlan | null, complete: ProductTerms): ProductTerms[] {
  const others = std ? planProducts(std).filter((p) => p.product !== "complete") : [];
  return [complete, ...others];
}

const answersSchema = z.object({
  clients: z.number().int().min(0).max(2),
  fee: z.number().int().min(0).max(2),
  years: z.number().int().min(0).max(2),
  standing: z.number().int().min(0).max(2),
});

export async function requestOffer(input: { answers: Partial<PracticeAnswers>; workLink: string }): Promise<ActionResult> {
  const e = await offerExpert();
  if ("error" in e) return { ok: false, error: e.error };
  const missingQ = PRACTICE_QUESTIONS.filter((q) => typeof input.answers[q] !== "number");
  if (missingQ.length) return { ok: false, error: "Answer all four questions." };
  const a = answersSchema.safeParse(input.answers);
  if (!a.success) return { ok: false, error: "Pick one answer for each question." };
  const workLink = (input.workLink ?? "").trim();
  if (workLink.length < 3) return { ok: false, error: "Tell us where we can see your work: a website, Google listing or Instagram." };
  if (workLink.length > 200) return { ok: false, error: "Keep the link under 200 characters." };

  await connectDB();
  const matrix = await getMatrix();
  const s = scorePractice(a.data, matrix);
  const std = await standardPlan();
  const now = new Date();
  const labels = Object.fromEntries(matrix.questions.map((q) => [q.id, q.options[a.data[q.id]]?.label ?? ""])) as Practice["labels"];
  const practice: Practice = { answers: a.data, labels, workLink, ...s, answeredAt: now.toISOString() };
  const products = productsWith(std, completeAt(std, "flat", s.rate));
  const offer = { rate: s.rate, score: s.score, matrixVersion: s.matrixVersion, at: now.toISOString() };
  const body = {
    products,
    ...legacyFields(products),
    payoutFrequency: "monthly" as const,
    customerDiscountPercent: std?.customerDiscountPercent ?? 10,
    holdDays: std?.holdDays ?? 7,
    minPayout: std?.minPayout ?? 500,
    offer,
  };

  const own = await ownPlan(e);
  if (own) {
    await PlanModel.updateOne({ _id: own.id }, { $set: { ...body, version: (own.version ?? 1) + 1, basePlanId: std?.id }, $unset: { proposedAt: 1, adjustedAt: 1 } });
  } else {
    const id = newId("plan");
    const copy = std ? (({ id: _id, ...rest }) => (void _id, rest))(std) : {};
    await PlanModel.create({ ...copy, ...body, _id: id, name: `Offer (${e.fullName || "expert"})`.slice(0, 80), categories: [], customFor: e.id, basePlanId: std?.id, version: 1, termsVersion: std?.termsVersion ?? 0 });
    await ExpertModel.updateOne({ _id: e.id }, { $set: { commissionPlanId: id } });
  }
  await ExpertModel.updateOne({ _id: e.id }, { $set: { practice }, $unset: { offerNote: 1, ...(e.agreementVersion ? UNACCEPT.$unset : {}) } });
  await refreshProposedCode(e.id);
  const { ip } = await requestMeta();
  await audit({ actor: e.id, action: "offer.requested", object: e.id, before: e.practice ? { practice: e.practice } : undefined, after: { practice, offer }, ip });
  return done(`Your offer: ₹${s.rate} a box.`);
}

const suggestSchema = z.object({
  feeType: z.enum(["flat", "percent"]),
  rate: z.coerce.number().min(0, "What you earn can't be negative."),
  discount: z.coerce.number().min(0, "The discount can't be negative.").max(50, "The discount can be at most 50%."),
  consultations: z.enum(["yes", "no"]),
  note: z.string().trim().max(1000, "Keep the note under 1,000 characters.").optional(),
});

export async function suggestChanges(form: FormData): Promise<ActionResult> {
  const e = await offerExpert();
  if ("error" in e) return { ok: false, error: e.error };
  const p = suggestSchema.safeParse(Object.fromEntries(form));
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the values." };
  const { feeType, rate, discount, consultations, note } = p.data;
  if (feeType === "flat" && rate > 10000) return { ok: false, error: "A fixed amount can be at most ₹10,000 a box." };
  if (feeType === "percent" && rate > 50) return { ok: false, error: "A share can be at most 50%." };

  await connectDB();
  const own = await ownPlan(e);
  if (!own?.offer) return { ok: false, error: "Answer “About your practice” first to get your offer." };
  const std = await standardPlan();
  const products = productsWith(std, completeAt(std, feeType, rate));
  const stdDiscount = std?.customerDiscountPercent ?? 10;
  const sameAsOffer = feeType === "flat" && rate === own.offer.rate && discount === stdDiscount;
  const before = planProducts(own).find((x) => x.product === "complete");
  const planChanged = before?.feeType !== feeType || before?.own !== rate || own.customerDiscountPercent !== discount;
  const optIn = consultations === "yes";

  if (planChanged) {
    await PlanModel.updateOne(
      { _id: own.id },
      { $set: { products, ...legacyFields(products), customerDiscountPercent: discount, version: (own.version ?? 1) + 1, ...(sameAsOffer ? {} : { proposedAt: new Date() }) }, ...(sameAsOffer ? { $unset: { proposedAt: 1 } } : {}) },
    );
  }
  await ExpertModel.updateOne(
    { _id: e.id },
    { $set: { consultationsOptIn: optIn, ...(note ? { offerNote: note } : {}) }, $unset: { ...(note ? {} : { offerNote: 1 }), ...(planChanged && e.agreementVersion ? UNACCEPT.$unset : {}) } },
  );
  if (planChanged) await refreshProposedCode(e.id);
  const { ip } = await requestMeta();
  await audit({ actor: e.id, action: "offer.changes_suggested", object: e.id, before: { complete: before, discount: own.customerDiscountPercent, consultations: e.consultationsOptIn, note: e.offerNote }, after: { feeType, rate, discount, consultations: optIn, note }, ip });
  if (!planChanged && !note && optIn === e.consultationsOptIn) return done("Nothing changed.");
  return done(planChanged && e.agreementVersion ? "Sent to FUYL. Please accept again with these terms." : "Sent to FUYL. They review it with your application.");
}

/** Drop the suggested changes and go back to the offer from the score. */
export async function backToOffer(): Promise<ActionResult> {
  const e = await offerExpert();
  if ("error" in e) return { ok: false, error: e.error };
  await connectDB();
  const own = await ownPlan(e);
  if (!own?.offer) return { ok: false, error: "Answer “About your practice” first to get your offer." };
  const std = await standardPlan();
  const products = productsWith(std, completeAt(std, "flat", own.offer.rate));
  await PlanModel.updateOne({ _id: own.id }, { $set: { products, ...legacyFields(products), customerDiscountPercent: std?.customerDiscountPercent ?? 10, version: (own.version ?? 1) + 1 }, $unset: { proposedAt: 1 } });
  await ExpertModel.updateOne({ _id: e.id }, { $unset: { offerNote: 1, ...(e.agreementVersion ? UNACCEPT.$unset : {}) } });
  await refreshProposedCode(e.id);
  const { ip } = await requestMeta();
  await audit({ actor: e.id, action: "offer.back_to_offer", object: e.id, ip });
  return done(e.agreementVersion ? "Back to your offer. Please accept again." : "Back to your offer.");
}
