"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { orderCommission } from "@/lib/commission";
import type { AdminUser, CommissionPlan, ContentStatus, Expert, ExpertStatus, OrderLine, ProductTerms, Profession, RepeatRule, Settings } from "@/lib/domain/types";
import { PRODUCTS } from "@/lib/products";
import { PROFESSION_LABEL } from "@/lib/format";
import { planTermsPending } from "@/lib/signup";
import { CLAIMS_CHECKLIST } from "@/lib/content";
import { toE164 } from "@/lib/phone";
import { variablesOf } from "@/lib/templates";
import type { ActionResult } from "./actions";
import { adminFor } from "./admin-session";
import { audit } from "./audit";
import { disconnectGoogle } from "./calendar";
import { assignExpert, cancelRequest, confirmRequest, onCompleted, proposeTime } from "./consultations";
import { newId } from "./crypto";
import { codeTaken, freeCode, refreshProposedCode, refreshProposedCodes } from "./expert-codes";
import { codeCandidates } from "@/lib/codes";
import { connectDB } from "./db";
import { env, productLink } from "./env";
import { notify, retryFailed, templateById } from "./messaging";
import {
  AdminModel,
  AgreementModel,
  ContentModel,
  DocumentModel,
  ExpertModel,
  OrderModel,
  PlanModel,
  PlanVersionModel,
  RecommendationModel,
  RequestModel,
  SettingsModel,
  TemplateModel,
} from "./models";
import { approveBatch, discardBatch, generateBatch, markFailed, markPaid, markPaidBulk } from "./payouts";
import { CONSULTING, PROFILE_FIELDS, profileSchema } from "./profile-schema";
import { requestMeta } from "./rate-limit";
import { plain } from "./serialize";
import { DEFAULT_SETTINGS } from "./settings";
import { markCodeManual, syncExpertCodes, syncMessage, syncPlanCodes } from "./shopify-discounts";
import { defaultTemplate } from "./template-defaults";

/** Admin server actions. Every one checks the admin session and role itself and writes the audit log. */

const ok = (message?: string): ActionResult => {
  revalidatePath("/", "layout");
  return { ok: true, message };
};
const fail = (error: string): ActionResult => ({ ok: false, error });
type Role = AdminUser["role"];

async function guard(role: Role = "admin"): Promise<AdminUser | ActionResult> {
  const a = await adminFor(role);
  if ("error" in a) return fail(a.error);
  await connectDB();
  return a;
}
const isAdmin = (a: AdminUser | ActionResult): a is AdminUser => "role" in a;
const appUrl = (p: string) => new URL(p, env().APP_URL).toString();

async function expertById(id: string): Promise<Expert | null> {
  const e = await ExpertModel.findById(id).lean();
  return e ? plain<Expert>(e) : null;
}

/* ----------------------------- Applications ------------------------------ */

async function suggestSlug(e: Expert): Promise<string> {
  const base = (e.fullName.split(/\s+/)[0] || "expert").toLowerCase().replace(/[^a-z]/g, "") || "expert";
  const last = (e.fullName.split(/\s+/).at(-1) ?? "").toLowerCase().replace(/[^a-z]/g, "");
  for (const s of [base, `${base}${last}`, ...Array.from({ length: 50 }, (_, i) => `${base}${i + 2}`)]) {
    if (!(await ExpertModel.exists({ refSlug: s, _id: { $ne: e.id } }))) return s;
  }
  return `${base}${Date.now() % 100000}`;
}

const CODE = /^[A-Z0-9]{4,20}$/;

export async function approveExpert(id: string, input: { planId: string; code?: string }): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  const e = await expertById(id);
  if (!e) return fail("Expert not found.");
  if (e.status !== "under_review") return fail(`${e.fullName} is ${e.status.replace("_", " ")}, not under review.`);
  const planDoc = await PlanModel.findById(input.planId).lean();
  if (!planDoc) return fail("Choose a commission plan.");
  const plan = plain<CommissionPlan>(planDoc);
  // The code made when they signed up, unless the discount changed since (then a fresh one in the same format).
  const proposed = e.proposedCode && codeCandidates(e.fullName, e.profession, plan.customerDiscountPercent).includes(e.proposedCode) ? e.proposedCode : undefined;
  const code = input.code?.trim().toUpperCase() || e.code || proposed || (await freeCode(e, plan.customerDiscountPercent));
  if (!CODE.test(code)) return fail("Codes are 4–20 letters and digits.");
  if (await codeTaken(code, e.id)) return fail(`The code ${code} is taken.`);
  const refSlug = e.refSlug ?? (await suggestSlug(e));
  const res = await ExpertModel.updateOne(
    { _id: id, status: "under_review" },
    { $set: { status: "active", commissionPlanId: plan.id, code, refSlug, approvedAt: new Date() }, $unset: { reviewNote: 1, statusNote: 1, proposedCode: 1 } },
  );
  if (!res.modifiedCount) return fail("Someone else just changed this application.");
  await DocumentModel.updateMany({ expertId: id, verifiedAt: { $exists: false } }, { $set: { verifiedAt: new Date(), verifiedBy: a.id } });
  await audit({ actor: a.id, action: "expert.approved", object: id, after: { plan: plan.id, code, refSlug } });
  // Create the code in Shopify before the welcome message tells them to share it.
  const sync = await syncExpertCodes(id);

  const link = productLink(refSlug).replace(/^https?:\/\//, "");
  const v = { name: e.fullName.split(" ")[0], code, link, portalLink: appUrl("/dashboard"), discount: plan.customerDiscountPercent, planName: plan.name };
  await notify("expert.welcome.whatsapp", e.phone, v, { expertId: id });
  await notify("expert.welcome.email", e.email, v, { expertId: id });
  return ok(`${e.fullName} approved with code ${code}. Welcome messages sent.${syncMessage(sync)}`);
}

export async function requestChanges(id: string, note: string): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  const clean = note.trim().slice(0, 1000);
  if (clean.length < 5) return fail("Tell the expert what to change.");
  const e = await expertById(id);
  if (!e || !["under_review", "changes_requested"].includes(e.status)) return fail("Only an application under review can be sent back.");
  await ExpertModel.updateOne({ _id: id }, { $set: { status: "changes_requested", reviewNote: clean } });
  await audit({ actor: a.id, action: "expert.changes_requested", object: id, after: { note: clean } });
  const v = { name: e.fullName.split(" ")[0], note: clean, portalLink: appUrl("/join") };
  await notify("expert.changes_requested.whatsapp", e.phone, v, { expertId: id });
  await notify("expert.changes_requested.email", e.email, v, { expertId: id });
  return ok("Sent back to the expert with your note.");
}

/** Pause, suspend, reactivate, or reject an application (recorded as suspended with the note). */
export async function setExpertStatus(id: string, status: Extract<ExpertStatus, "active" | "paused" | "suspended">, note: string): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  const e = await expertById(id);
  if (!e) return fail("Expert not found.");
  const clean = note.trim().slice(0, 500);
  if (status !== "active" && clean.length < 3) return fail("Add a reason; the expert sees it.");
  if (status === "active" && (!e.code || !e.commissionPlanId)) return fail("Approve the application first; it has no code or plan yet.");
  const before = e.status;
  const rejecting = before === "under_review" && status === "suspended";
  await ExpertModel.updateOne(
    { _id: id },
    status === "active" ? { $set: { status }, $unset: { statusNote: 1, rejectedAt: 1 } } : { $set: { status, statusNote: clean, ...(rejecting ? { rejectedAt: new Date() } : {}) } },
  );
  if (status === "suspended") {
    const { SessionModel } = await import("./models");
    await SessionModel.deleteMany({ expertId: id });
  }
  await audit({ actor: a.id, action: `expert.${status === "active" ? "reactivated" : status}`, object: id, before: { status: before }, after: { status, note: clean } });
  const label = before === "under_review" && status === "suspended" ? "not approved" : status === "active" ? "active again" : status;
  await notify("expert.status.email", e.email, { name: e.fullName.split(" ")[0], status: label, note: clean }, { expertId: id });
  const sync = e.code ? await syncExpertCodes(id) : null;
  // Calls still assigned to them need another expert; the queue flags them too.
  const calls = status === "active" ? 0 : await RequestModel.countDocuments({ expertId: id, status: { $in: ["requested", "reassigned", "rescheduled", "confirmed"] }, slotStart: { $gte: new Date() } });
  const callsNote = calls ? ` They still have ${calls} upcoming consultation${calls === 1 ? "" : "s"}; reassign ${calls === 1 ? "it" : "them"} in the queue.` : "";
  return ok(`${e.fullName} is now ${label}.${sync ? syncMessage(sync) : ""}${callsNote}`);
}

export async function assignPlan(expertId: string, planId: string): Promise<ActionResult> {
  const e = await expertById(expertId);
  if (!e) return fail("Expert not found.");
  // Commercials are locked once an expert is approved: only a super admin can move them.
  const approved = Boolean(e.code);
  const a = await guard(approved ? "super_admin" : "admin");
  if (!isAdmin(a)) return approved ? fail(`${e.fullName} is approved, so their commercials are locked. Only a super admin can change them.`) : a;
  const plan = await PlanModel.findById(planId).lean<{ _id: string; name: string; terms?: string; termsVersion?: number; customFor?: string }>();
  if (!plan) return fail("Plan not found.");
  if (plan.customFor && plan.customFor !== expertId) return fail(`${plan.name} was made for another expert.`);
  if (e.commissionPlanId === planId) return fail(`${e.fullName} is already on ${plan.name}.`);
  await ExpertModel.updateOne({ _id: expertId }, { $set: { commissionPlanId: planId } });
  if (!approved) await refreshProposedCode(expertId);
  await audit({ actor: a.id, action: "expert.plan_assigned", object: expertId, before: { plan: e.commissionPlanId }, after: { plan: planId } });
  const sync = e.code ? await syncExpertCodes(expertId) : null;
  const held = planTermsPending(e, { id: plan._id, terms: plan.terms, termsVersion: plan.termsVersion });
  if (held) await notifyPlanTerms([expertId], plan.name, plan.termsVersion ?? 1);
  return ok(
    `${plan.name} applies to ${e.fullName}'s new orders. Earlier orders keep their commission.${held ? " Their payouts wait until they accept this plan's terms; they've been asked to." : ""}${sync ? syncMessage(sync) : ""}`,
  );
}

export async function addExtraCode(expertId: string, raw: string): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  const code = raw.trim().toUpperCase();
  if (!CODE.test(code)) return fail("Codes are 4–20 letters and digits.");
  if (await codeTaken(code)) return fail(`The code ${code} is taken.`);
  const res = await ExpertModel.updateOne({ _id: expertId, code: { $exists: true } }, { $addToSet: { extraCodes: code } });
  if (!res.matchedCount) return fail("Approve the expert before adding campaign codes.");
  await audit({ actor: a.id, action: "expert.code_added", object: expertId, after: { code } });
  return ok(`${code} added.${syncMessage(await syncExpertCodes(expertId))}`);
}

/** The team created this code in Shopify by hand (automatic sync is off). */
export async function markCodeCreated(expertId: string, code: string): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  if (!(await markCodeManual(expertId, code))) return fail("Code not found. Use Sync codes first.");
  await audit({ actor: a.id, action: "code.created_manually", object: expertId, after: { code } });
  return ok(`${code} marked as created in Shopify.`);
}

export async function removeExtraCode(expertId: string, code: string): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  await ExpertModel.updateOne({ _id: expertId }, { $pull: { extraCodes: code } });
  await audit({ actor: a.id, action: "expert.code_removed", object: expertId, before: { code } });
  return ok(`${code} removed.${syncMessage(await syncExpertCodes(expertId))}`);
}

/** Admin: push this expert's codes to Shopify now (after fixing a failure). */
export async function syncCodesAction(expertId: string): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  const r = await syncExpertCodes(expertId);
  await audit({ actor: a.id, action: "expert.codes_synced", object: expertId, after: r });
  if (!r.configured) return fail("Shopify isn't connected. Set SHOPIFY_STORE_DOMAIN and SHOPIFY_ADMIN_TOKEN.");
  if (r.failed) return fail(`Shopify sync failed: ${r.error}`);
  return ok(r.synced ? `${r.synced} code${r.synced === 1 ? "" : "s"} in sync with Shopify.` : "No codes to sync yet.");
}

export async function setDocumentVerified(docId: string, verified: boolean): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  const res = await DocumentModel.updateOne({ _id: docId }, verified ? { $set: { verifiedAt: new Date(), verifiedBy: a.id } } : { $unset: { verifiedAt: 1, verifiedBy: 1 } });
  if (!res.matchedCount) return fail("Document not found.");
  await audit({ actor: a.id, action: verified ? "document.verified" : "document.unverified", object: docId });
  return ok(verified ? "Marked verified" : "Verification removed");
}

export async function adminSaveProfile(expertId: string, form: FormData): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  const e = await expertById(expertId);
  if (!e) return fail("Expert not found.");
  const p = profileSchema.safeParse(Object.fromEntries(PROFILE_FIELDS.map((k) => [k, form.get(k) ?? ""])));
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the form.");
  const v = p.data;
  const update = {
    ...v,
    displayName: v.fullName,
    instagram: v.instagram ? `@${v.instagram.replace(/^@/, "")}` : "",
    consultationsOptIn: CONSULTING.includes(v.profession) && v.consultationsOptIn,
  };
  await ExpertModel.updateOne({ _id: expertId }, v.email !== e.email ? { $set: update, $unset: { emailVerifiedAt: 1 } } : { $set: update });
  await audit({ actor: a.id, action: "expert.profile_edited_by_admin", object: expertId, after: update });
  return ok("Profile saved");
}

/* -------------------------------- Queue ----------------------------------- */

const result = (r: { ok: boolean; message?: string; error?: string }): ActionResult => (r.ok ? ok(r.message) : fail(r.error ?? "Failed"));

export async function queueAssign(id: string, expertId: string, force: boolean): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  return result(await assignExpert(id, expertId, a.id, force));
}

export async function queueConfirm(id: string, meetLink: string): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  return result(await confirmRequest(id, a.id, meetLink));
}

/** `local` is "YYYY-MM-DDTHH:mm" in IST from a datetime-local input. */
export async function queuePropose(id: string, local: string, expertId?: string): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return fail("Pick a date and time.");
  const r = await RequestModel.findById(id, { expertId: 1 }).lean<{ expertId?: string }>();
  if (!r) return fail("Request not found.");
  if (expertId && expertId !== r.expertId) {
    const as = await assignExpert(id, expertId, a.id, true);
    if (!as.ok) return result(as);
  }
  return result(await proposeTime(id, a.id, new Date(`${local}:00+05:30`)));
}

export async function queueCancel(id: string, reason: string): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  return result(await cancelRequest(id, a.id, reason));
}

export async function queueOutcome(id: string, outcome: "completed" | "no_show"): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  const r = await RequestModel.findById(id, { status: 1, slotStart: 1 }).lean<{ status: string; slotStart: Date }>();
  if (!r) return fail("Request not found.");
  if (r.slotStart.getTime() > Date.now()) return fail("The call hasn't happened yet.");
  if (!["confirmed", "completed", "no_show"].includes(r.status)) return fail("Only confirmed consultations can be marked.");
  await RequestModel.updateOne({ _id: id }, { $set: { status: outcome, outcomeAt: new Date() } });
  if (outcome === "completed" && r.status !== "completed") await onCompleted(id);
  await audit({ actor: a.id, action: `consultation.${outcome}`, object: id, before: { status: r.status } });
  return ok(outcome === "completed" ? "Marked completed" : "Marked no-show");
}

/* ------------------------------- Content ---------------------------------- */

const CHECKS: string[] = CLAIMS_CHECKLIST.map((c) => c.id);

export async function reviewContent(
  id: string,
  action: "start" | "changes" | "approve" | "publish" | "archive",
  input: { comment?: string; checklist?: string[]; where?: string },
): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  const item = await ContentModel.findById(id).lean<{ _id: string; status: ContentStatus; expertId: string; title: string; publishedWhere?: string }>();
  if (!item) return fail("Content not found.");
  const allowed: Record<typeof action, ContentStatus[]> = {
    start: ["submitted"],
    changes: ["submitted", "in_review", "approved"],
    approve: ["submitted", "in_review"],
    publish: ["approved", "published"],
    archive: ["approved", "published", "changes_requested", "submitted", "in_review"],
  };
  if (!allowed[action].includes(item.status)) return fail(`Can't ${action} content that is ${item.status.replace("_", " ")}.`);
  const set: Record<string, unknown> = { reviewedBy: a.id, reviewedAt: new Date() };
  const comment = input.comment?.trim().slice(0, 1000);
  let next: ContentStatus;
  if (action === "start") next = "in_review";
  else if (action === "changes") {
    if (!comment || comment.length < 5) return fail("Tell the expert what to change.");
    next = "changes_requested";
    set.adminComment = comment;
  } else if (action === "approve") {
    const ticked = (input.checklist ?? []).filter((c) => CHECKS.includes(c));
    if (ticked.length !== CHECKS.length) return fail("Tick every claims check before approving.");
    next = "approved";
    set.checklist = ticked;
    if (comment) set.adminComment = comment;
  } else if (action === "publish") {
    const where = input.where?.trim().slice(0, 300);
    if (!where) return fail("Record where it was published (page, post link or ad).");
    next = "published";
    set.publishedWhere = item.status === "published" && item.publishedWhere ? `${item.publishedWhere}; ${where}`.slice(0, 1000) : where;
    set.publishedAt = new Date();
  } else next = "archived";
  set.status = next;
  await ContentModel.updateOne({ _id: id }, { $set: set });
  await audit({ actor: a.id, action: `content.${next}`, object: id, before: { status: item.status }, after: { comment, where: set.publishedWhere } });
  if (next !== "in_review") {
    const e = await expertById(item.expertId);
    if (e)
      await notify(
        "expert.content_reviewed.email",
        e.email,
        { name: e.fullName.split(" ")[0], title: item.title, status: next.replace("_", " "), comment: comment || (set.publishedWhere ? `Published: ${set.publishedWhere}` : ""), portalLink: appUrl("/content") },
        { expertId: e.id },
      );
  }
  return ok(`Content ${next.replace("_", " ")}.`);
}

/* ------------------------------- Plans ------------------------------------ */

const productSchema = z.object({
  feeType: z.enum(["flat", "percent"]),
  own: z.coerce.number().min(0),
  fuylLead: z.coerce.number().min(0),
  repeatKind: z.enum(["same", "first_only", "none_after"]),
  months: z.coerce.number().min(0).max(60),
  codeRequired: z.boolean(),
});

const planSchema = z.object({
  id: z.string().optional(),
  customFor: z.string().optional(),
  name: z.string().trim().min(3).max(80),
  categories: z.array(z.enum(Object.keys(PROFESSION_LABEL) as [Profession, ...Profession[]])),
  note: z.string().trim().max(300).optional(),
  terms: z.string().trim().max(10_000, "Keep plan terms under 10,000 characters.").optional(),
  customerDiscountPercent: z.coerce.number().min(0).max(50),
  holdDays: z.coerce.number().refine((n) => [7, 10, 15].includes(n), "The buffer is 7, 10 or 15 days."),
  minPayout: z.coerce.number().min(0).max(100000),
});

/** Read the product blocks (fields p_<product>_<field>) from the plan form. */
function productsFrom(form: FormData): ProductTerms[] | string {
  const out: ProductTerms[] = [];
  for (const id of form.getAll("products").map(String)) {
    const info = PRODUCTS.find((x) => x.id === id);
    if (!info) continue;
    const g = (k: string) => form.get(`p_${id}_${k}`);
    const p = productSchema.safeParse({ feeType: g("feeType"), own: g("own"), fuylLead: g("fuylLead"), repeatKind: g("repeatKind"), months: g("months") ?? 0, codeRequired: g("codeRequired") === "on" });
    if (!p.success) return `${info.name}: ${p.error.issues[0]?.message ?? "check the values"}`;
    const v = p.data;
    const max = v.feeType === "flat" ? 10_000 : 50;
    if (v.own > max || v.fuylLead > max) return `${info.name}: ${v.feeType === "flat" ? "a flat fee can be at most ₹10,000 a unit" : "a rate can be at most 50%"}.`;
    if (v.repeatKind === "none_after" && v.months < 1) return `${info.name}: say for how many months repeat orders earn.`;
    const repeat: RepeatRule = v.repeatKind === "none_after" ? { kind: "none_after", months: Math.round(v.months) } : { kind: v.repeatKind };
    out.push({ product: info.id, feeType: v.feeType, own: v.own, fuylLead: v.fuylLead, repeat, codeRequired: v.codeRequired });
  }
  return out;
}

export async function savePlan(form: FormData): Promise<ActionResult> {
  const raw = Object.fromEntries(form) as Record<string, string>;
  const p = planSchema.safeParse({
    ...raw,
    categories: form.getAll("categories"),
    id: raw.id || undefined,
    customFor: raw.customFor || undefined,
    note: raw.note || undefined,
    terms: raw.terms || undefined,
  });
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the plan.");
  const v = p.data;
  // Profession plans are super-admin only; a plan for one expert can be adjusted by any admin until they're approved.
  let role: Role = "super_admin";
  if (v.customFor) {
    const owner = await ExpertModel.findById(v.customFor, { status: 1 }).lean<{ status: string }>();
    if (!owner) return fail("Expert not found.");
    if (!["draft", "under_review", "changes_requested"].includes(owner.status)) role = "super_admin";
    else role = "admin";
  }
  const a = await guard(role);
  if (!isAdmin(a)) return a.ok === false && v.customFor ? fail("This expert is approved, so their commercials are locked. Only a super admin can change them.") : a;
  const products = productsFrom(form);
  if (typeof products === "string") return fail(products);
  if (!products.length && !v.note) return fail("Include at least one product, or add a note for non-commission terms.");
  const complete = products.find((x) => x.product === "complete") ?? products[0];
  const body = {
    name: v.name,
    categories: v.customFor ? [] : v.categories,
    customFor: v.customFor,
    note: v.note,
    terms: v.terms ?? "",
    products,
    payoutFrequency: "monthly" as const,
    // Older single-product fields, kept in step with the FUYL Complete+ block.
    feeType: complete?.feeType ?? "percent",
    flatFee: complete?.feeType === "flat" ? complete.own : 0,
    ownPercent: complete?.feeType === "percent" ? complete.own : 0,
    fuylLeadPercent: complete?.feeType === "percent" ? complete.fuylLead : 0,
    repeat: complete?.repeat ?? { kind: "same" },
    customerDiscountPercent: v.customerDiscountPercent,
    holdDays: v.holdDays,
    minPayout: v.minPayout,
  };
  // A profession's default plan is unique: take the categories off other plans.
  if (body.categories.length) await PlanModel.updateMany({ _id: { $ne: v.id }, categories: { $in: body.categories } }, { $pull: { categories: { $in: body.categories } } });
  if (v.id) {
    const before = await PlanModel.findById(v.id).lean<Record<string, unknown> & { version?: number; terms?: string; termsVersion?: number; customerDiscountPercent?: number }>();
    if (!before) return fail("Plan not found.");
    const version = (before.version ?? 1) + 1;
    const termsChanged = (before.terms ?? "").trim() !== body.terms;
    const termsVersion = termsChanged && body.terms ? (before.termsVersion ?? 0) + 1 : (before.termsVersion ?? (body.terms ? 1 : 0));
    await PlanVersionModel.create({ _id: newId("plv"), planId: v.id, version: before.version ?? 1, plan: before, changedBy: a.id, changedAt: new Date() });
    await PlanModel.updateOne({ _id: v.id }, { $set: { ...body, version, termsVersion } });
    await audit({ actor: a.id, action: "plan.updated", object: v.id, before, after: { ...body, version, termsVersion } });
    if (before.customerDiscountPercent !== body.customerDiscountPercent) {
      await syncPlanCodes(v.id);
      await refreshProposedCodes(v.id);
    }
    let reaccept = "";
    if (termsChanged && body.terms) {
      const onPlan = await ExpertModel.find({ commissionPlanId: v.id, code: { $exists: true } }, { _id: 1 }).lean<{ _id: string }[]>();
      await notifyPlanTerms(onPlan.map((x) => x._id), v.name, termsVersion);
      reaccept = onPlan.length ? ` The ${onPlan.length} expert${onPlan.length === 1 ? " on it has" : "s on it have"} been asked to accept the new terms; their payouts wait until they do.` : "";
    }
    return ok(`${v.name} saved as version ${version}. It applies to new orders; earlier orders keep their commission.${reaccept}`);
  }
  const id = newId("plan");
  await PlanModel.create({ _id: id, ...body, version: 1, termsVersion: body.terms ? 1 : 0 });
  await audit({ actor: a.id, action: "plan.created", object: id, after: body });
  return ok(`${v.name} created.`);
}

/**
 * Give one expert their own copy of their plan, so their commercials can be
 * adjusted without changing anyone else's. Any admin while the application is
 * open; a super admin once they're approved.
 */
export async function adjustForExpert(expertId: string): Promise<ActionResult> {
  const e = await ExpertModel.findById(expertId).lean<Expert & { _id: string }>();
  if (!e) return fail("Expert not found.");
  const open = ["draft", "under_review", "changes_requested"].includes(e.status);
  const a = await guard(open ? "admin" : "super_admin");
  if (!isAdmin(a)) return open ? a : fail("This expert is approved, so their commercials are locked. Only a super admin can change them.");
  const current = e.commissionPlanId ? await PlanModel.findById(e.commissionPlanId).lean() : await PlanModel.findOne({ categories: e.profession }).lean();
  if (!current) return fail(`There's no plan for ${PROFESSION_LABEL[e.profession]} yet. Create one in Commission plans first.`);
  const base = plain<CommissionPlan>(current);
  if (base.customFor === expertId) return ok("This expert already has their own plan. Use Edit commercials.");
  const id = newId("plan");
  const { id: _old, ...rest } = base;
  void _old;
  await PlanModel.create({ ...rest, _id: id, name: `${base.name} (${e.fullName})`.slice(0, 80), categories: [], customFor: expertId, version: 1, termsVersion: base.termsVersion ?? 0 });
  const set: Record<string, unknown> = { commissionPlanId: id };
  // Terms they already accepted on the plan this copies carry over.
  if (e.planTerms?.planId === base.id) set.planTerms = { ...e.planTerms, planId: id };
  await ExpertModel.updateOne({ _id: expertId }, { $set: set });
  await refreshProposedCode(expertId);
  await audit({ actor: a.id, action: "plan.adjusted_for_expert", object: expertId, before: { planId: base.id }, after: { planId: id } });
  return ok(`${e.fullName} now has their own copy of ${base.name}. Use Edit commercials to change it.`);
}

/** Move every approved expert in the plan's professions onto it. */
export async function applyPlanToCategories(planId: string): Promise<ActionResult> {
  const a = await guard("super_admin");
  if (!isAdmin(a)) return a;
  const plan = await PlanModel.findById(planId).lean<{ name: string; categories: string[]; terms?: string; termsVersion?: number }>();
  if (!plan?.categories.length) return fail("Give the plan at least one profession first.");
  // Experts with their own adjusted plan keep it.
  const custom = (await PlanModel.find({ customFor: { $exists: true } }, { _id: 1 }).lean<{ _id: string }[]>()).map((x) => x._id);
  const moving = await ExpertModel.find(
    { profession: { $in: plan.categories }, code: { $exists: true }, commissionPlanId: { $nin: [planId, ...custom] } },
    { _id: 1 },
  ).lean<{ _id: string }[]>();
  const res = await ExpertModel.updateMany({ _id: { $in: moving.map((x) => x._id) } }, { $set: { commissionPlanId: planId } });
  await audit({ actor: a.id, action: "plan.applied_to_categories", object: planId, after: { categories: plan.categories, experts: res.modifiedCount } });
  if (res.modifiedCount) await syncPlanCodes(planId);
  const hasTerms = Boolean(plan.terms?.trim());
  if (hasTerms && moving.length) await notifyPlanTerms(moving.map((x) => x._id), plan.name, plan.termsVersion ?? 1);
  return ok(
    `${plan.name} now applies to ${res.modifiedCount} more experts' new orders.${hasTerms && res.modifiedCount ? " Their payouts wait until they accept the plan's terms; they've been asked to." : ""}`,
  );
}

/** Ask experts to accept a plan's terms (new plan, or the terms changed). Their payouts wait until they do. */
async function notifyPlanTerms(expertIds: string[], planName: string, termsVersion: number) {
  const experts = await ExpertModel.find({ _id: { $in: expertIds }, status: { $in: ["active", "paused"] } }, { fullName: 1, email: 1 }).lean<
    { _id: string; fullName: string; email?: string }[]
  >();
  for (const e of experts) {
    await notify("expert.plan_terms.email", e.email, { name: e.fullName.split(" ")[0], plan: planName, version: String(termsVersion), portalLink: appUrl("/profile") }, { expertId: e._id });
  }
}

/* ------------------------------ Agreements -------------------------------- */

export async function publishAgreement(form: FormData): Promise<ActionResult> {
  const a = await guard("super_admin");
  if (!isAdmin(a)) return a;
  const version = String(form.get("version") ?? "").trim();
  const title = String(form.get("title") ?? "").trim();
  const body = String(form.get("body") ?? "").trim();
  const clauses = String(form.get("clauses") ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l, i) => {
      const m = l.match(/^([a-z0-9_]{2,30}):\s*(.+)$/i);
      return m ? { id: m[1].toLowerCase(), label: m[2] } : { id: `clause_${i + 1}`, label: l };
    });
  if (!/^v\d+(\.\d+)?$/.test(version)) return fail('Use a version like "v1.1".');
  if (title.length < 5 || body.length < 200) return fail("Add the title and the full agreement text.");
  if (clauses.length < 2) return fail("List the key clauses the expert ticks, one per line.");
  if (await AgreementModel.exists({ _id: version })) return fail(`${version} already exists.`);
  await AgreementModel.create({ _id: version, title, body, clauses, publishedAt: new Date() });
  await audit({ actor: a.id, action: "agreement.published", object: version, after: { title, clauses: clauses.map((c) => c.id) } });
  const experts = await ExpertModel.find({ status: { $in: ["active", "paused"] } }, { fullName: 1, email: 1 }).lean<{ _id: string; fullName: string; email?: string }[]>();
  for (const e of experts) await notify("expert.new_agreement.email", e.email, { name: e.fullName.split(" ")[0], version, portalLink: appUrl("/profile") }, { expertId: e._id });
  return ok(`${version} published. ${experts.length} experts were asked to accept it; their payouts wait until they do.`);
}

/** Re-send the "please accept the agreement" email to one expert who hasn't accepted the latest version. */
export async function remindAgreement(expertId: string): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  const latest = await AgreementModel.findOne().sort({ publishedAt: -1 }).lean<{ _id: string }>();
  const e = await expertById(expertId);
  if (!latest || !e) return fail("Expert or agreement not found.");
  if (e.agreementVersion === latest._id) return fail(`${e.fullName} has already accepted ${latest._id}.`);
  if (!e.email) return fail(`${e.fullName} has no email address.`);
  const r = await notify("expert.new_agreement.email", e.email, { name: e.fullName.split(" ")[0], version: latest._id, portalLink: appUrl("/profile") }, { expertId });
  await audit({ actor: a.id, action: "agreement.reminded", object: expertId, after: { version: latest._id } });
  return r.status === "failed" ? fail(`Not sent: ${r.error}`) : ok(`Reminder sent to ${e.fullName}.`);
}

/* -------------------------------- Orders ---------------------------------- */

export async function reassignOrder(orderId: string, expertId: string, source: "code" | "link" | "fuyl_lead", reason: string): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  const clean = reason.trim().slice(0, 300);
  if (clean.length < 5) return fail("Give a reason; it's logged.");
  const o = await OrderModel.findById(orderId).lean<
    Record<string, unknown> & { expertId?: string; paidOutIn?: string; payoutId?: string; netValue: number; placedAt: Date; customerHashes?: string[]; lines?: OrderLine[]; product?: string; units?: number }
  >();
  if (!o) return fail("Order not found.");
  if (o.paidOutIn) return fail("This order's commission has already been paid, so it can't be moved. Settle the difference with the expert directly; this note isn't saved.");
  if (o.payoutId) return fail("This order is in an open payout batch. Discard the draft batch, change the order, then prepare the batch again.");
  if (expertId !== "none" && expertId === o.expertId) return fail("The order is already credited to this expert.");
  let set: Record<string, unknown>;
  if (expertId === "none") {
    set = { rule: "manual" };
    await OrderModel.updateOne({ _id: orderId }, { $set: set, $unset: { expertId: 1, source: 1, commission: 1, planId: 1, planVersion: 1, isRepeat: 1 } });
  } else {
    const e = await expertById(expertId);
    if (!e?.commissionPlanId || (e.status !== "active" && e.status !== "paused")) return fail("Choose an active or paused expert.");
    const plan = plain<CommissionPlan>(await PlanModel.findById(e.commissionPlanId).lean());
    // Repeat or first order is judged against the new expert's own history with this customer.
    const prior = o.customerHashes?.length
      ? await OrderModel.findOne({ _id: { $ne: orderId }, expertId, customerHashes: { $in: o.customerHashes }, placedAt: { $lt: o.placedAt } }, { placedAt: 1 })
          .sort({ placedAt: 1 })
          .lean<{ placedAt: Date }>()
      : null;
    const isRepeat = Boolean(prior);
    const c = orderCommission(
      plan,
      { source, isRepeat, netValue: o.netValue, placedAt: new Date(o.placedAt).toISOString(), lines: o.lines, product: o.product, units: o.units },
      prior?.placedAt,
    );
    set = {
      expertId,
      source,
      rule: "manual",
      isRepeat,
      commission: c.total,
      lines: c.lines,
      planId: plan.id,
      planVersion: plan.version ?? 1,
    };
    await OrderModel.updateOne({ _id: orderId }, { $set: set });
  }
  // The previous expert no longer gets credit for converting a lead or recommendation into this order.
  if (o.expertId && o.expertId !== expertId) {
    await RequestModel.updateMany({ expertId: o.expertId, convertedOrderId: orderId }, { $unset: { convertedOrderId: 1 } });
    await RecommendationModel.updateMany({ expertId: o.expertId, orderId }, { $set: { status: "sent" }, $unset: { orderId: 1 } });
  }
  await audit({ actor: a.id, action: "order.reassigned", object: orderId, before: { expertId: o.expertId, source: o.source, commission: o.commission }, after: { ...set, reason: clean } });
  return ok("Attribution changed and logged.");
}

/* -------------------------------- Payouts --------------------------------- */

export async function generateBatchAction(): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  return result(await generateBatch(a.id));
}
export async function approveBatchAction(batchId: string): Promise<ActionResult> {
  const a = await guard("super_admin");
  if (!isAdmin(a)) return a;
  return result(await approveBatch(batchId, a.id));
}
export async function discardBatchAction(batchId: string): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  return result(await discardBatch(batchId, a.id));
}
export async function markPaidAction(payoutId: string, utr: string): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  return result(await markPaid(payoutId, utr, a.id));
}
export async function markFailedAction(payoutId: string, reason: string): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  return result(await markFailed(payoutId, reason, a.id));
}
export async function bulkUtrAction(batchId: string, text: string): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  return result(await markPaidBulk(text, batchId, a.id));
}

/* ------------------------------- Templates -------------------------------- */

export async function saveTemplate(id: string, form: FormData): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  const d = defaultTemplate(id);
  if (!d) return fail("Unknown template.");
  const body = String(form.get("body") ?? "").trim();
  const subject = String(form.get("subject") ?? "").trim();
  const providerName = String(form.get("providerName") ?? "").trim();
  const language = String(form.get("language") ?? "").trim() || "en";
  if (body.length < 5) return fail("The message can't be empty.");
  const known = new Set(variablesOf(`${d.subject ?? ""} ${d.body}`));
  const unknown = variablesOf(`${subject} ${body}`).filter((v) => !known.has(v));
  if (unknown.length) return fail(`Unknown variables: ${unknown.map((v) => `{{${v}}}`).join(", ")}. Available: ${[...known].map((v) => `{{${v}}}`).join(", ")}.`);
  let params = d.params;
  if (d.channel === "whatsapp") {
    params = String(form.get("params") ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const bad = params.filter((p) => !known.has(p));
    if (bad.length) return fail(`Unknown parameters: ${bad.join(", ")}.`);
    if (!/^[a-z0-9_]{1,512}$/.test(providerName)) return fail("The approved WhatsApp template name uses lowercase letters, digits and underscores.");
  }
  const before = await templateById(id);
  await TemplateModel.updateOne(
    { _id: id },
    { $set: { channel: d.channel, description: d.description, body, subject: d.channel === "email" ? subject : undefined, providerName: d.channel === "whatsapp" ? providerName : undefined, language, params, updatedAt: new Date(), updatedBy: a.id } },
    { upsert: true },
  );
  await audit({ actor: a.id, action: "template.updated", object: id, before: { body: before?.body, subject: before?.subject }, after: { body, subject } });
  return ok("Template saved.");
}

export async function resetTemplate(id: string): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  await TemplateModel.deleteOne({ _id: id });
  await audit({ actor: a.id, action: "template.reset", object: id });
  return ok("Back to the default text.");
}

export async function testTemplate(id: string): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  const t = await templateById(id);
  if (!t) return fail("Unknown template.");
  const to = t.channel === "whatsapp" ? a.phone : a.email;
  if (!to) return fail(a.role === "super_admin" ? "Add your email in Team to receive test emails." : "Ask a super admin to add your email in Team to receive test emails.");
  const sample = Object.fromEntries(variablesOf(`${t.subject ?? ""} ${t.body}`).map((v) => [v, `[${v}]`]));
  const r = await notify(id, to, sample);
  return r.status === "failed" ? fail(`Not sent: ${r.error}`) : ok(r.status === "logged" ? "Test printed to the server console (development)." : `Test sent to ${to}.`);
}

export async function retryMessages(): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  const n = await retryFailed(200);
  return ok(`${n} messages sent on retry.`);
}

/* --------------------------------- Team ----------------------------------- */

export async function addAdmin(form: FormData): Promise<ActionResult> {
  const a = await guard("super_admin");
  if (!isAdmin(a)) return a;
  const name = String(form.get("name") ?? "").trim();
  const phone = toE164(String(form.get("phone") ?? ""));
  const email = String(form.get("email") ?? "").trim();
  const role = form.get("role") === "super_admin" ? "super_admin" : "admin";
  if (name.length < 2) return fail("Enter their name.");
  if (!phone) return fail("Enter a 10-digit Indian mobile number.");
  if (email && !z.email().safeParse(email).success) return fail("Enter a valid email.");
  if (await AdminModel.exists({ phone })) return fail("That number is already on the team.");
  const id = newId("adm");
  await AdminModel.create({ _id: id, name, phone, email: email || undefined, role, active: true });
  await audit({ actor: a.id, action: "admin.added", object: id, after: { name, role } });
  return ok(`${name} can now sign in at /admin with ${phone}.`);
}

export async function updateAdmin(id: string, patch: { role?: Role; active?: boolean }): Promise<ActionResult> {
  const a = await guard("super_admin");
  if (!isAdmin(a)) return a;
  if (id === a.id) return fail("You can't change your own access.");
  const set: Record<string, unknown> = {};
  if (patch.role) set.role = patch.role === "super_admin" ? "super_admin" : "admin";
  if (patch.active !== undefined) set.active = patch.active;
  await AdminModel.updateOne({ _id: id }, { $set: set });
  if (patch.active === false) {
    const { AdminSessionModel } = await import("./models");
    await AdminSessionModel.deleteMany({ adminId: id });
  }
  await audit({ actor: a.id, action: "admin.updated", object: id, after: set });
  return ok("Team member updated.");
}

/** A team member's email (test sends and alerts). Anyone can set their own; super admins can set anyone's. */
export async function setAdminEmail(id: string, raw: string): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  if (id !== a.id && a.role !== "super_admin") return fail("Only a super admin can change someone else's email.");
  const email = raw.trim().toLowerCase();
  if (email && !z.email().safeParse(email).success) return fail("That doesn't look like an email address.");
  const before = await AdminModel.findById(id, { email: 1 }).lean<{ email?: string }>();
  if (!before) return fail("Team member not found.");
  await AdminModel.updateOne({ _id: id }, email ? { $set: { email } } : { $unset: { email: 1 } });
  await audit({ actor: a.id, action: "admin.email_changed", object: id, before: { email: before.email }, after: { email } });
  return ok(email ? `Email set to ${email}.` : "Email removed.");
}

/* ------------------------------- Settings --------------------------------- */

const settingsSchema = z.object({
  holdHours: z.coerce.number().min(1).max(72),
  confirmWithin: z.string().trim().min(3).max(60),
  attributionDays: z.coerce.number().int().min(1).max(180),
  tdsPercent: z.coerce.number().min(0).max(30),
  tdsThreshold: z.coerce.number().min(0).max(10_000_000),
  payoutDay: z.coerce.number().int().min(1).max(28),
  adminAlertEmail: z.union([z.literal(""), z.email()]),
  adminAlertPhone: z.string().trim(),
  supportEmail: z.email("Enter a valid support email."),
  supportReplyWithin: z.string().trim().min(2, "Say how soon you reply, e.g. 1 working day.").max(40),
  shopifyAutoCodes: z.boolean(),
});

/** Forget the connected Google account; confirming then asks for a meeting link again. */
export async function disconnectGoogleAction(): Promise<ActionResult> {
  const a = await guard("super_admin");
  if (!isAdmin(a)) return a;
  const gone = await disconnectGoogle();
  if (!gone) return fail("No Google account is connected.");
  const { ip } = await requestMeta();
  await audit({ actor: a.id, action: "google.disconnected", object: "google_calendar", before: { email: gone.email }, ip });
  revalidatePath("/admin/settings");
  return ok(`Disconnected ${gone.email ?? "the Google account"}. Confirming a call now asks for a meeting link.`);
}

export async function saveSettings(form: FormData): Promise<ActionResult> {
  const a = await guard("super_admin");
  if (!isAdmin(a)) return a;
  const p = settingsSchema.safeParse({ ...Object.fromEntries(form), shopifyAutoCodes: form.get("shopifyAutoCodes") === "on" });
  if (!p.success) return fail(`${p.error.issues[0]?.path.join(".")}: ${p.error.issues[0]?.message}`);
  const phone = p.data.adminAlertPhone ? toE164(p.data.adminAlertPhone) : "";
  if (phone === null) return fail("The alert phone must be a 10-digit Indian mobile number.");
  const value: Settings = { ...DEFAULT_SETTINGS, ...p.data, adminAlertEmail: p.data.adminAlertEmail || undefined, adminAlertPhone: phone || undefined };
  const before = await SettingsModel.findById("programme").lean();
  await SettingsModel.updateOne({ _id: "programme" }, { $set: { value, updatedAt: new Date(), updatedBy: a.id } }, { upsert: true });
  const { ip } = await requestMeta();
  await audit({ actor: a.id, action: "settings.updated", object: "programme", before: before?.value, after: value, ip });
  return ok("Settings saved.");
}

/**
 * For stores whose courier doesn't send delivery back to Shopify: mark an order delivered by hand, so its
 * commission starts the hold period. Goes through the same path as the store's own delivery event.
 */
export async function markOrderDelivered(orderId: string): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  const o = await OrderModel.findById(orderId).lean<{ storeOrderId: string; state: string }>();
  if (!o) return fail("Order not found.");
  if (o.state !== "placed") return fail(`This order is already ${o.state}.`);
  const { ingestOrderEvent } = await import("./orders");
  const r = await ingestOrderEvent({ kind: "delivered", storeOrderId: o.storeOrderId, at: new Date() }, a.id);
  if (r.status !== "updated") return fail("The order couldn't be updated. Reload and try again.");
  await audit({ actor: a.id, action: "order.marked_delivered", object: orderId, before: { state: "placed" }, after: { state: "delivered" } });
  return ok("Marked delivered. Commission is approved after the plan's hold period.");
}
