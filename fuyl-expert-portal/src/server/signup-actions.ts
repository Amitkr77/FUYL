"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { CommissionPlan, DocumentType, Expert } from "@/lib/domain/types";
import { planChanges } from "@/lib/plan-text";
import { sameText } from "@/lib/text-diff";
import { missing } from "@/lib/signup";
import { CONSULTING, PROFILE_FIELDS, profileSchema } from "./profile-schema";
import type { ActionResult } from "./actions";
import { audit } from "./audit";
import { sendVerification } from "./email-verify";
import { env } from "./env";
import { notify } from "./messaging";
import { getSettings } from "./settings";
import { PROFESSION_LABEL } from "@/lib/format";
import { encrypt, newId } from "./crypto";
import { refreshProposedCode } from "./expert-codes";
import { connectDB } from "./db";
import { DOC_LIMIT_MB } from "@/lib/limits";
import { deleteFile, MAX_FILE_BYTES, putFile, sniffType, type StoredFile } from "./files";
import { AcceptanceModel, AdminModel, DocumentModel, ExpertModel, PlanModel, type PayoutDoc } from "./models";
import { legacyFields, productsFrom, sharedTermsSchema } from "./plan-input";
import { issueOtp, verifyOtp } from "./otp";
import { currentAgreement, planById, standardPlan } from "./queries";
import { rateLimitShared, requestMeta } from "./rate-limit";
import { plain } from "./serialize";
import { requireExpert } from "./session";

const EDITABLE: Expert["status"][] = ["draft", "changes_requested"];
const LOCKED = "Your profile is with FUYL for review. You can edit it again if FUYL asks for changes.";

/** Approved experts can't change their profile or payout details, unless FUYL opened them for edits after a query. */
const LIVE_LOCKED = "Your details are locked since FUYL approved you. To change something, use Raise a query on your profile page.";
const isLive = (e: Expert) => e.status === "active" || e.status === "paused";
const unlocked = (e: Expert) => Boolean(e.editableUntil && Date.parse(e.editableUntil) > Date.now());

const done = (message?: string): ActionResult => {
  revalidatePath("/", "layout");
  return { ok: true, message };
};

/** Signed-in expert whose signup is still open (draft or changes requested). */
async function draftExpert(): Promise<Expert | { error: string }> {
  const e = await requireExpert();
  return EDITABLE.includes(e.status) ? e : { error: LOCKED };
}

/* ------------------------------- Profile --------------------------------- */



/** Save the profile form. Used by signup step 1 and by approved experts editing their profile. */
export async function saveProfile(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const e = await requireExpert();
  const editingLive = isLive(e);
  if (editingLive && !unlocked(e)) return { ok: false, error: LIVE_LOCKED };
  if (!editingLive && !EDITABLE.includes(e.status)) return { ok: false, error: LOCKED };

  const raw = Object.fromEntries(PROFILE_FIELDS.map((k) => [k, form.get(k) ?? ""]));
  const p = profileSchema.safeParse(raw);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the form." };
  const v = p.data;
  if (editingLive && v.profession !== e.profession) return { ok: false, error: "To change your profession, please contact FUYL. It needs a new review." };
  if (editingLive && (!v.city || !v.qualification || !v.shortBio || !v.languages.length || !v.email)) {
    return { ok: false, error: "City, qualification, email, languages and short bio can't be empty on a live profile." };
  }

  const update = {
    ...v,
    displayName: v.fullName,
    instagram: v.instagram ? `@${v.instagram.replace(/^@/, "")}` : "",
    consultationsOptIn: CONSULTING.includes(v.profession) && v.consultationsOptIn,
  };
  await connectDB();
  const emailChanged = v.email !== e.email;
  if (emailChanged && v.email && !(await rateLimitShared(`verify:${e.id}`, 5, 60 * 60_000)).ok) return { ok: false, error: "You've changed your email several times. Please wait a while before changing it again." };
  // Their name goes on the agreement: a new name means accepting it again.
  const renamed = !editingLive && Boolean(e.agreementVersion) && v.fullName !== e.fullName;
  const unset = { ...(emailChanged ? { emailVerifiedAt: 1 } : {}), ...(renamed ? UNACCEPT.$unset : {}) };
  await ExpertModel.updateOne({ _id: e.id }, Object.keys(unset).length ? { $set: update, $unset: unset } : { $set: update });
  if (emailChanged && v.email) await sendVerification({ id: e.id, fullName: v.fullName, email: v.email });
  if (!editingLive) await refreshProposedCode(e.id);
  if (editingLive) {
    const { ip } = await requestMeta();
    await audit({ actor: e.id, action: "expert.profile_updated", object: e.id, before: pick(e, Object.keys(update)), after: update, ip });
  }
  const saved = editingLive ? "Profile saved" : renamed ? "Draft saved. Your name changed, so please accept the agreement again" : "Draft saved";
  return done(emailChanged && v.email ? `${saved}. Check ${v.email} for a link to confirm it.` : saved);
}

const pick = (o: object, keys: string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => keys.includes(k)));

/* ------------------------------ Documents -------------------------------- */

const DOC_TYPES = ["degree", "registration", "pan", "aadhaar", "other"] as const;

export async function uploadDocument(form: FormData): Promise<ActionResult> {
  const e = await draftExpert();
  if ("error" in e) return { ok: false, error: e.error };
  if (!(await rateLimitShared(`upload:${e.id}`, 30, 60 * 60_000)).ok) return { ok: false, error: "Too many uploads. Please try again later." };

  const type = z.enum(DOC_TYPES).safeParse(form.get("type"));
  const file = form.get("file");
  if (!type.success) return { ok: false, error: "Choose what this document is." };
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a file to upload." };
  if (file.size > MAX_FILE_BYTES) return { ok: false, error: `Files can be up to ${DOC_LIMIT_MB} MB.` };

  const data = Buffer.from(await file.arrayBuffer());
  const contentType = sniffType(data.subarray(0, 16));
  if (!contentType) return { ok: false, error: "Upload a PDF, JPG, PNG or WebP file." };

  await connectDB();
  if ((await DocumentModel.countDocuments({ expertId: e.id })) >= 12) return { ok: false, error: "You've uploaded the maximum number of documents. Remove one first." };

  const filename = file.name.replace(/[^\w.\- ]+/g, "_").slice(0, 100) || "document";
  let stored;
  try {
    stored = await putFile(data, filename, contentType, { expertId: e.id, kind: "document" });
  } catch (err) {
    console.error("[files] upload failed", err);
    return { ok: false, error: "The upload didn't go through. Please try again." };
  }
  const id = newId("doc");
  await DocumentModel.create({ _id: id, expertId: e.id, type: type.data, filename, contentType, size: file.size, ...stored, uploadedAt: new Date() });
  const { ip } = await requestMeta();
  await audit({ actor: e.id, action: "document.uploaded", object: id, after: { type: type.data, filename, size: file.size }, ip });
  return done("Uploaded");
}

/* ---------------------------- Profile photo ------------------------------ */

const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

/**
 * Upload or replace the profile photo: while applying, or as an approved expert. Approved experts
 * add their first photo any time; replacing it follows the usual lock (Raise a query, or edits unlocked).
 */
export async function uploadPhoto(form: FormData): Promise<ActionResult> {
  const e = await requireExpert();
  if (isLive(e) ? Boolean(e.photoAt) && !unlocked(e) : !EDITABLE.includes(e.status)) return { ok: false, error: isLive(e) ? LIVE_LOCKED : LOCKED };
  if (!(await rateLimitShared(`photo:${e.id}`, 20, 60 * 60_000)).ok) return { ok: false, error: "Too many uploads. Please try again later." };
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a photo." };
  if (file.size > PHOTO_MAX_BYTES) return { ok: false, error: "Photos can be up to 5 MB." };
  const data = Buffer.from(await file.arrayBuffer());
  const contentType = sniffType(data.subarray(0, 16));
  if (!contentType || contentType === "application/pdf") return { ok: false, error: "Upload a JPG, PNG or WebP photo." };

  await connectDB();
  let stored: StoredFile;
  try {
    stored = await putFile(data, "photo", contentType, { expertId: e.id, kind: "photo" });
  } catch (err) {
    console.error("[files] photo upload failed", err);
    return { ok: false, error: "The upload didn't go through. Please try again." };
  }
  const before = await ExpertModel.findById(e.id).select("+photo").lean<{ photo?: StoredFile }>();
  await ExpertModel.updateOne({ _id: e.id }, { $set: { photo: { ...stored, contentType, size: data.length }, photoAt: new Date() } });
  await deleteFile(before?.photo);
  const { ip } = await requestMeta();
  await audit({ actor: e.id, action: "expert.photo_uploaded", object: e.id, after: { size: data.length, contentType }, ip });
  return done("Photo saved");
}

export async function deleteDocument(id: string): Promise<ActionResult> {
  const e = await draftExpert();
  if ("error" in e) return { ok: false, error: e.error };
  await connectDB();
  const doc = await DocumentModel.findOneAndDelete({ _id: id, expertId: e.id }).lean<StoredFile & { type: DocumentType }>();
  if (!doc) return { ok: false, error: "Document not found." };
  await deleteFile(doc);
  await audit({ actor: e.id, action: "document.deleted", object: id, before: { type: doc.type } });
  return done("Removed");
}

/* ------------------------------ Agreement -------------------------------- */

export async function sendAgreementOtp(): Promise<ActionResult> {
  const e = await requireExpert();
  const { ip } = await requestMeta();
  const r = await issueOtp("agreement", e.phone, ip);
  return r.ok ? { ok: true, message: r.undelivered ? "WhatsApp couldn't deliver the code" : "Code sent on WhatsApp", devCode: r.devCode } : r;
}

/**
 * E-accept the partner agreement: every key clause ticked plus an OTP to the
 * expert's phone. Stores name, time, IP, device and version (spec Module 2).
 * Also used by active experts re-accepting a new version.
 */
/** The plan whose terms an expert accepts: their own plan, or the standard one. */
async function planFor(e: Expert) {
  // A plan that was removed falls back to the standard one rather than breaking the signup.
  return (e.commissionPlanId ? await planById(e.commissionPlanId).catch(() => null) : null) ?? standardPlan();
}

export interface AgreementComments {
  /** Clause id → the expert's comment on it. */
  clauses?: Record<string, string>;
  /** One overall comment. */
  note?: string;
}

export async function acceptAgreement(input: {
  version: string;
  clauses: string[];
  code: string;
  termsVersion?: number;
  comments?: AgreementComments;
  /** The plan and text the expert was shown; refused if either changed since (another tab, an admin edit). */
  planId?: string;
  planVersion?: number;
  text?: string;
}): Promise<ActionResult> {
  const e = await requireExpert();
  if (!(EDITABLE.includes(e.status) || e.status === "active" || e.status === "paused")) return { ok: false, error: LOCKED };
  if (!e.fullName) return { ok: false, error: "Add your full name in step 1 first. It goes on the agreement." };
  if (e.offerFlow && !e.practice && !isLive(e)) return { ok: false, error: "Answer “About your practice” first to get your offer." };
  const agreement = await currentAgreement();
  if (input.version !== agreement.version) return { ok: false, error: "A newer agreement was just published. Please reload and read it." };
  const required = agreement.clauses.map((c) => c.id);
  if (!required.every((id) => input.clauses.includes(id))) return { ok: false, error: "Tick every clause to accept." };
  const plan = await planFor(e);
  const terms = plan?.terms?.trim() ? plan : null;
  if (terms && input.termsVersion !== (terms.termsVersion ?? 1)) return { ok: false, error: "Your plan terms were just updated. Please reload and read them." };
  const changed = "Your commission or the agreement changed since this page loaded. Please reload and read it again.";
  if (input.planVersion !== undefined && plan && (input.planId !== plan.id || input.planVersion !== (plan.version ?? 1))) return { ok: false, error: changed };
  if (input.text !== undefined && !sameText(input.text, ownAgreementText(e, agreement.version) ?? agreement.body)) return { ok: false, error: changed };

  const otp = await verifyOtp("agreement", e.phone, input.code.trim());
  if (!otp.ok) return otp;

  const meta = await requestMeta();
  const acceptedAt = new Date();
  const id = newId("acc");
  await connectDB();
  const planRecord = plan ? { planId: plan.id, planVersion: plan.version ?? 1, termsVersion: terms ? (terms.termsVersion ?? 1) : undefined, terms: terms?.terms } : {};
  const comments = agreement.clauses
    .map((c) => ({ clauseId: c.id, label: c.label, text: String(input.comments?.clauses?.[c.id] ?? "").trim().slice(0, 1000) }))
    .filter((c) => c.text);
  const note = String(input.comments?.note ?? "").trim().slice(0, 2000) || undefined;
  const own = ownAgreementText(e, agreement.version);
  await AcceptanceModel.create({ _id: id, expertId: e.id, version: agreement.version, name: e.fullName, clauses: required, comments, note, body: own, acceptedAt, ...planRecord, ...meta });
  const set: Record<string, unknown> = { agreementVersion: agreement.version, agreementAcceptedAt: acceptedAt };
  if (plan) set.acceptedPlan = { id: plan.id, version: plan.version ?? 1 };
  if (terms) set.planTerms = { planId: terms.id, termsVersion: terms.termsVersion ?? 1, acceptedAt: acceptedAt.toISOString() };
  await ExpertModel.updateOne({ _id: e.id }, { $set: set });
  await audit({ actor: e.id, action: "agreement.accepted", object: id, after: { version: agreement.version, plan: plan?.id, termsVersion: terms?.termsVersion, comments: comments.length, note: Boolean(note) }, ip: meta.ip });
  return done("Agreement accepted");
}

/* --------------------------- Agreement text ------------------------------ */

/** The expert's own wording, if they edited the text of this agreement version. */
function ownAgreementText(e: Expert, version: string): string | undefined {
  return e.agreementText?.basedOn === version ? e.agreementText.body : undefined;
}

/**
 * The expert proposes their own wording of the agreement text while their
 * application is open. The key clauses they tick stay FUYL's. FUYL sees what
 * changed and approves it or sends the application back.
 */
export async function saveMyAgreementText(body: string): Promise<ActionResult> {
  const e = await draftExpert();
  if ("error" in e) return { ok: false, error: e.error };
  const text = String(body ?? "").replace(/\r\n/g, "\n").trim();
  if (text.length < 50) return { ok: false, error: "The agreement text can't be empty." };
  if (text.length > 30_000) return { ok: false, error: "Keep the agreement text under 30,000 characters." };
  const agreement = await currentAgreement();
  const before = ownAgreementText(e, agreement.version);
  if (before !== undefined ? sameText(before, text) : sameText(agreement.body, text)) return done("No changes to save");
  await connectDB();
  const wasAccepted = Boolean(e.agreementVersion);
  const update = sameText(agreement.body, text)
    ? { $unset: { agreementText: 1, ...(wasAccepted ? UNACCEPT.$unset : {}) } }
    : { $set: { agreementText: { body: text, basedOn: agreement.version, editedAt: new Date().toISOString() } }, ...(wasAccepted ? UNACCEPT : {}) };
  await ExpertModel.updateOne({ _id: e.id }, update);
  const { ip } = await requestMeta();
  await audit({ actor: e.id, action: "agreement.text_proposed", object: e.id, after: { basedOn: agreement.version, length: text.length }, ip });
  return done(wasAccepted ? "Agreement text saved. Please accept the agreement again." : "Agreement text saved. FUYL reviews it with your application.");
}

/** Go back to FUYL's own wording of the agreement. */
export async function resetMyAgreementText(): Promise<ActionResult> {
  const e = await draftExpert();
  if ("error" in e) return { ok: false, error: e.error };
  if (!e.agreementText) return done("You're on FUYL's text already");
  await connectDB();
  await ExpertModel.updateOne({ _id: e.id }, { $unset: { agreementText: 1, ...(e.agreementVersion ? UNACCEPT.$unset : {}) } });
  const { ip } = await requestMeta();
  await audit({ actor: e.id, action: "agreement.text_withdrawn", object: e.id, ip });
  return done(e.agreementVersion ? "Back on FUYL's text. Please accept the agreement again." : "Back on FUYL's text");
}

/* ----------------------------- Commercials -------------------------------- */

/** What the expert accepted no longer matches: they read and accept again. */
const UNACCEPT = { $unset: { agreementVersion: 1, agreementAcceptedAt: 1, planTerms: 1, acceptedPlan: 1 } };

/**
 * The expert proposes their own commercials while their application is open.
 * They go on a plan for this expert only (the same one FUYL adjusts from the
 * admin panel), so FUYL sees exactly what was proposed and approves with it.
 */
export async function saveMyCommercials(form: FormData): Promise<ActionResult> {
  const e = await draftExpert();
  if ("error" in e) return { ok: false, error: e.error };
  const shared = sharedTermsSchema.safeParse(Object.fromEntries(form));
  if (!shared.success) return { ok: false, error: shared.error.issues[0]?.message ?? "Check the values." };
  const products = productsFrom(form);
  if (typeof products === "string") return { ok: false, error: products };

  await connectDB();
  const mine = e.commissionPlanId ? await PlanModel.findById(e.commissionPlanId).lean() : null;
  const own = mine && (mine as { customFor?: string }).customFor === e.id ? plain<CommissionPlan>(mine) : null;
  const base = own ?? (await standardPlan());
  if (!products.length && !base?.note) return { ok: false, error: "Include at least one product." };

  const body = { products, payoutFrequency: "monthly" as const, ...legacyFields(products), ...shared.data };
  if (own && !planChanges(own, { ...own, ...body }).length) return done("No changes to save");
  // Back to exactly FUYL's standard: drop their own terms instead of keeping a copy that matches it.
  const std = await standardPlan();
  if (own && std && !planChanges(std, { ...std, ...body }).length) return resetMyCommercials();

  if (own) {
    await PlanModel.updateOne({ _id: own.id }, { $set: { ...body, version: (own.version ?? 1) + 1, proposedAt: new Date() } });
  } else {
    if (base && !planChanges(base, { ...base, ...body }).length) return done("These are the standard terms already");
    const id = newId("plan");
    const name = `${base?.name ?? "Proposed terms"} (${e.fullName || "expert"})`.slice(0, 80);
    const copy = base ? (({ id: _id, ...rest }) => (void _id, rest))(base) : {};
    await PlanModel.create({ ...copy, ...body, _id: id, name, categories: [], customFor: e.id, basePlanId: base?.id, version: 1, termsVersion: base?.termsVersion ?? 0, proposedAt: new Date() });
    await ExpertModel.updateOne({ _id: e.id }, { $set: { commissionPlanId: id } });
  }
  const wasAccepted = Boolean(e.agreementVersion);
  if (wasAccepted) await ExpertModel.updateOne({ _id: e.id }, UNACCEPT);
  await refreshProposedCode(e.id);
  const { ip } = await requestMeta();
  await audit({ actor: e.id, action: "plan.proposed_by_expert", object: e.id, before: own ?? (base ? { planId: base.id } : undefined), after: body, ip });
  return done(wasAccepted ? "Request sent. Please accept the agreement again with these terms." : "Request sent. FUYL reviews it with your application.");
}

/** Drop the expert's proposed commercials and go back to the standard terms. */
export async function resetMyCommercials(): Promise<ActionResult> {
  const e = await draftExpert();
  if ("error" in e) return { ok: false, error: e.error };
  await connectDB();
  const mine = e.commissionPlanId ? await PlanModel.findById(e.commissionPlanId, { customFor: 1 }).lean<{ customFor?: string }>() : null;
  if (mine?.customFor !== e.id) return done("You're on the standard terms already");
  await PlanModel.deleteOne({ _id: e.commissionPlanId, customFor: e.id });
  await ExpertModel.updateOne({ _id: e.id }, { $unset: { commissionPlanId: 1, ...(e.agreementVersion ? UNACCEPT.$unset : {}) } });
  await refreshProposedCode(e.id);
  const { ip } = await requestMeta();
  await audit({ actor: e.id, action: "plan.proposal_withdrawn", object: e.id, before: { planId: e.commissionPlanId }, ip });
  return done(e.agreementVersion ? "Back on the standard terms. Please accept the agreement again." : "Back on the standard terms");
}

/* ------------------------------- Payout ---------------------------------- */

const payoutSchema = z
  .object({
    method: z.enum(["upi", "bank"]),
    pan: z.string().trim().toUpperCase().regex(/^[A-Z]{5}\d{4}[A-Z]$/, "Enter a valid 10-character PAN, like ABCDE1234F"),
    upiId: z.string().trim().max(60).optional(),
    accountName: z.string().trim().max(80).optional(),
    accountNumber: z.string().trim().optional(),
    ifsc: z.string().trim().toUpperCase().optional(),
    gstin: z
      .string()
      .trim()
      .toUpperCase()
      .refine((v) => !v || /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v), "Enter a valid 15-character GSTIN, or leave it empty"),
    billingAddress: z.string().trim().min(10, "Enter your billing address").max(300),
  })
  .superRefine((v, ctx) => {
    if (v.method === "upi" && !/^[\w.\-]{2,}@[A-Za-z]{2,}$/.test(v.upiId ?? "")) ctx.addIssue({ code: "custom", message: "Enter a UPI ID like name@okbank" });
    if (v.method === "bank") {
      if (!v.accountName || v.accountName.length < 2) ctx.addIssue({ code: "custom", message: "Enter the account holder's name" });
      if (!/^\d{9,18}$/.test(v.accountNumber ?? "")) ctx.addIssue({ code: "custom", message: "Enter a 9 to 18 digit account number" });
      if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(v.ifsc ?? "")) ctx.addIssue({ code: "custom", message: "Enter a valid IFSC, like HDFC0001234" });
    }
  });

/**
 * PAN and bank account number are stored AES-256-GCM encrypted; only the
 * last four characters are kept in the clear for display.
 */
export async function savePayout(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const e = await requireExpert();
  if (!(EDITABLE.includes(e.status) || isLive(e))) return { ok: false, error: LOCKED };
  await connectDB();
  const before = await ExpertModel.findById(e.id).select("+payout").lean<{ payout?: PayoutDoc }>();
  // Approved without payout details: they can add them once; changing them later needs a query.
  if (isLive(e) && !unlocked(e) && before?.payout?.method) return { ok: false, error: LIVE_LOCKED };
  const raw = Object.fromEntries(["method", "pan", "upiId", "accountName", "accountNumber", "ifsc", "gstin", "billingAddress"].map((k) => [k, String(form.get(k) ?? "")]));
  const p = payoutSchema.safeParse(raw);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the form." };
  const v = p.data;

  // PAN and account number are re-entered on every save; nothing is decrypted for display.
  const payout: PayoutDoc = {
    method: v.method,
    panEnc: encrypt(v.pan),
    panLast4: v.pan.slice(-4),
    gstin: v.gstin || undefined,
    billingAddress: v.billingAddress,
    updatedAt: new Date(),
    ...(v.method === "upi"
      ? { upiId: v.upiId }
      : { accountName: v.accountName, bankAccountEnc: encrypt(v.accountNumber!), bankLast4: v.accountNumber!.slice(-4), ifsc: v.ifsc }),
  };
  const payoutLabel = v.method === "upi" ? `UPI ${v.upiId}` : `Bank ••••${payout.bankLast4}`;
  await ExpertModel.updateOne({ _id: e.id }, { $set: { payout, payoutLabel } });

  const masked = (d?: PayoutDoc) => d && { method: d.method, upiId: d.upiId, bankLast4: d.bankLast4, ifsc: d.ifsc, panLast4: d.panLast4, gstin: d.gstin };
  const { ip } = await requestMeta();
  await audit({ actor: e.id, action: "payout.updated", object: e.id, before: masked(before?.payout), after: masked(payout), ip });
  return done("Payout details saved");
}

/* --------------------------- Submit for review --------------------------- */

export async function submitForReview(): Promise<ActionResult> {
  const e = await draftExpert();
  if ("error" in e) return { ok: false, error: e.error };
  await connectDB();
  const [docs, withPayout, agreement, plan] = await Promise.all([
    DocumentModel.find({ expertId: e.id }, { type: 1 }).lean<{ type: DocumentType }[]>(),
    ExpertModel.findById(e.id).select("+payout").lean<{ payout?: PayoutDoc }>(),
    currentAgreement(),
    planFor(e),
  ]);
  const m = missing({ expert: e, plan, documents: docs, payoutMethod: withPayout?.payout?.method, agreementVersion: agreement.version });
  if (!m.complete) {
    const all = [...m.profile, ...m.documents, ...m.agreement];
    return { ok: false, error: `Still needed: ${all.join(", ")}.` };
  }
  const res = await ExpertModel.updateOne({ _id: e.id, status: { $in: EDITABLE } }, { $set: { status: "under_review", submittedAt: new Date() }, $unset: { reviewNote: 1 } });
  if (!res.modifiedCount) return { ok: false, error: LOCKED };
  const { ip } = await requestMeta();
  await audit({ actor: e.id, action: "expert.submitted", object: e.id, before: { status: e.status }, after: { status: "under_review" }, ip });
  const link = new URL(`/admin/experts/${e.id}`, env().APP_URL).toString();
  const s = await getSettings();
  const emails = s.adminAlertEmail ? [s.adminAlertEmail] : (await AdminModel.find({ active: true }).lean<{ email?: string }[]>()).map((a) => a.email).filter(Boolean);
  for (const to of emails) await notify("admin.application.email", to as string, { name: e.fullName, profession: PROFESSION_LABEL[e.profession], city: e.city, link });
  return done("Sent to FUYL for review");
}


/** Send the email verification link again. */
export async function resendVerification(): Promise<ActionResult> {
  const e = await requireExpert();
  if (!e.email) return { ok: false, error: "Add your email in your profile first." };
  if (e.emailVerifiedAt) return { ok: true, message: "Your email is already confirmed." };
  if (!(await rateLimitShared(`verify:${e.id}`, 5, 60 * 60_000)).ok) return { ok: false, error: "Please wait a while before asking again." };
  await sendVerification(e);
  return { ok: true, message: `Link sent to ${e.email}` };
}
