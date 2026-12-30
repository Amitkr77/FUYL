"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { orderCommission } from "@/lib/commission";
import type { AdminUser, CommissionPlan, ContentStatus, DocumentType, Expert, ExpertStatus, OrderLine, Settings } from "@/lib/domain/types";
import { STANDARD_PLAN_ID } from "@/lib/products";
import { missing } from "@/lib/signup";
import { planChanges } from "@/lib/plan-text";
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
import { env } from "./env";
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
import { legacyFields, productsFrom, sharedTermsSchema } from "./plan-input";
import { requestMeta } from "./rate-limit";
import { syncShopifyOrders } from "./shopify-orders";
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
  // They're approved on the plan they accepted: their own proposal, or the standard one.
  const theirs = e.commissionPlanId ?? STANDARD_PLAN_ID;
  if (input.planId !== theirs) return fail("Approve them on the commission they accepted. To change it, use Request changes.");
  const planDoc = await PlanModel.findById(theirs).lean();
  if (!planDoc) return fail("Their commission plan is missing. Use Request changes so they can pick the standard one again.");
  const plan = plain<CommissionPlan>(planDoc);
  // The same checks as sending for review, in case anything changed since (a new agreement, their terms edited).
  const [docs, withPayout, latest] = await Promise.all([
    DocumentModel.find({ expertId: id }, { type: 1 }).lean<{ type: DocumentType }[]>(),
    ExpertModel.findById(id).select("+payout").lean<{ payout?: { method?: "upi" | "bank" } }>(),
    AgreementModel.findOne().sort({ publishedAt: -1 }).lean<{ _id: string }>(),
  ]);
  const m = missing({ expert: e, plan, documents: docs, payoutMethod: withPayout?.payout?.method, agreementVersion: latest?._id ?? "" });
  if (!m.complete) return fail(`Not ready to approve: ${[...m.profile, ...m.documents, ...m.agreement].join(", ")}. Use Request changes to send it back.`);
  // The code made when they signed up, unless the discount changed since (then a fresh one in the same format).
  const proposed = e.proposedCode && codeCandidates(e.fullName, e.profession, plan.customerDiscountPercent).includes(e.proposedCode) ? e.proposedCode : undefined;
  const code = input.code?.trim().toUpperCase() || e.code || proposed || (await freeCode(e, plan.customerDiscountPercent));
  if (!CODE.test(code)) return fail("Codes are 4–20 letters and digits.");
  if (await codeTaken(code, e.id)) return fail(`The code ${code} is taken.`);
  const refSlug = e.refSlug ?? (await suggestSlug(e));
  // Commercials lock at approval: on the standard plan they get their own copy, so later edits to the standard don't change them.
  let planId = plan.id;
  if (plan.id === STANDARD_PLAN_ID) {
    planId = newId("plan");
    const { id: _std, ...rest } = plan;
    void _std;
    await PlanModel.create({ ...rest, _id: planId, name: `${plan.name} (${e.fullName})`.slice(0, 80), categories: [], customFor: id, basePlanId: STANDARD_PLAN_ID, version: 1 });
  }
  const res = await ExpertModel.updateOne(
    { _id: id, status: "under_review" },
    {
      $set: {
        status: "active",
        commissionPlanId: planId,
        code,
        refSlug,
        approvedAt: new Date(),
        // Offers from the score matrix are checked against real orders three months on.
        ...(e.offerFlow ? { reviewDueAt: new Date(Date.now() + 91 * 24 * 3600 * 1000) } : {}),
      },
      $unset: { reviewNote: 1, statusNote: 1, proposedCode: 1 },
    },
  );
  if (!res.modifiedCount) {
    if (planId !== plan.id) await PlanModel.deleteOne({ _id: planId });
    return fail("Someone else just changed this application.");
  }
  await DocumentModel.updateMany({ expertId: id, verifiedAt: { $exists: false } }, { $set: { verifiedAt: new Date(), verifiedBy: a.id } });
  await audit({ actor: a.id, action: "expert.approved", object: id, after: { plan: planId, from: plan.id, planVersion: plan.version ?? 1, code, refSlug } });
  // Create the code in Shopify before the welcome message tells them to share it.
  const sync = await syncExpertCodes(id);

  // The welcome tells them to share the code, so it waits until the code works in Shopify.
  const { welcomeOrHold } = await import("./welcome");
  if (await welcomeOrHold(id)) return ok(`${e.fullName} approved with code ${code}. Welcome messages sent.${syncMessage(sync)}`);
  const why = sync.configured ? `Shopify couldn't create it yet (${sync.error ?? "unknown error"}). Fix that, then use Sync codes on their page` : "Create it in Shopify by hand, then tick it off on their page";
  return ok(`${e.fullName} approved with code ${code}. The welcome message is held until the code is live in Shopify: ${why}. It goes out automatically then.`);
}

export async function requestChanges(id: string, note: string): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  const clean = note.trim().slice(0, 1000);
  if (clean.length < 5) return fail("Tell the expert what to change.");
  const e = await expertById(id);
  if (!e || !["under_review", "changes_requested"].includes(e.status)) return fail("Only an application under review can be sent back.");
  if (e.archivedAt) return fail("Restore them from the archive first.");
  const res = await ExpertModel.updateOne({ _id: id, status: { $in: ["under_review", "changes_requested"] } }, { $set: { status: "changes_requested", reviewNote: clean } });
  if (!res.modifiedCount) return fail("Someone else just changed this application. Reload the page.");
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
  if (e.archivedAt) return fail("Restore them from the archive first.");
  if (status === "active" && (!e.code || !e.commissionPlanId)) return fail("Approve the application first; it has no code or plan yet.");
  if (status === "paused" && e.status !== "active") return fail("Only an active expert can be paused.");
  const before = e.status;
  if (before === status) return fail(`They're already ${status}.`);
  const rejecting = before === "under_review" && status === "suspended";
  await ExpertModel.updateOne(
    { _id: id },
    status === "active"
      ? { $set: { status }, $unset: { statusNote: 1, rejectedAt: 1, statusBefore: 1 } }
      : { $set: { status, statusNote: clean, ...(status === "suspended" ? { statusBefore: before } : {}), ...(rejecting ? { rejectedAt: new Date() } : {}) } },
  );
  if (status === "suspended") {
    const { SessionModel } = await import("./models");
    await SessionModel.deleteMany({ expertId: id });
  }
  await audit({ actor: a.id, action: `expert.${status === "active" ? "reactivated" : status}`, object: id, before: { status: before }, after: { status, note: clean } });
  const label = rejecting ? "not approved" : status === "active" ? "active again" : status;
  await notify("expert.status.email", e.email, { name: e.fullName.split(" ")[0], status: label, note: clean }, { expertId: id });
  const sync = e.code ? await syncExpertCodes(id) : null;
  // Calls still assigned to them need another expert; the queue flags them too.
  const calls = status === "active" ? 0 : await RequestModel.countDocuments({ expertId: id, status: { $in: ["requested", "reassigned", "rescheduled", "confirmed"] }, slotStart: { $gte: new Date() } });
  const callsNote = calls ? ` They still have ${calls} upcoming consultation${calls === 1 ? "" : "s"}; reassign ${calls === 1 ? "it" : "them"} in the queue.` : "";
  return ok(`${e.fullName} is now ${label}.${sync ? syncMessage(sync) : ""}${callsNote}`);
}

/** A suspended or turned-down application goes back to where it was, so they can carry on. */
export async function restoreApplication(id: string): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  const e = await expertById(id);
  if (!e) return fail("Expert not found.");
  if (e.archivedAt) return fail("Restore them from the archive first.");
  if (e.status !== "suspended" || e.code) return fail("Only a suspended application can be restored this way.");
  const back = e.statusBefore && ["draft", "changes_requested", "under_review"].includes(e.statusBefore) ? e.statusBefore : "draft";
  await ExpertModel.updateOne({ _id: id }, { $set: { status: back }, $unset: { statusNote: 1, rejectedAt: 1, statusBefore: 1 } });
  await audit({ actor: a.id, action: "expert.restored", object: id, before: { status: e.status }, after: { status: back } });
  const where = back === "under_review" ? "back under review" : back === "changes_requested" ? "back with changes requested" : "back to signing up";
  return ok(`${e.fullName || "The application"} is ${where}. They can sign in again.`);
}

/** Archived: hidden from the lists and unable to sign in. Only for profiles with nothing live. */
export async function archiveExpert(id: string, note: string): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  const e = await expertById(id);
  if (!e) return fail("Expert not found.");
  if (e.archivedAt) return fail("Already archived.");
  if (e.status === "active" || e.status === "paused") return fail("Suspend them first, so their code is switched off.");
  if (e.status === "under_review") return fail("Reject or send back the application first.");
  const clean = note.trim().slice(0, 500);
  if (clean.length < 3) return fail("Add a reason, for the team.");
  await ExpertModel.updateOne({ _id: id }, { $set: { archivedAt: new Date(), archiveNote: clean } });
  const { SessionModel } = await import("./models");
  await SessionModel.deleteMany({ expertId: id });
  await audit({ actor: a.id, action: "expert.archived", object: id, before: { status: e.status }, after: { note: clean } });
  return ok(`${e.fullName || "The profile"} is archived. Find it under the Archived tab.`);
}

export async function unarchiveExpert(id: string): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  const e = await expertById(id);
  if (!e) return fail("Expert not found.");
  if (!e.archivedAt) return fail("They aren't archived.");
  await ExpertModel.updateOne({ _id: id }, { $unset: { archivedAt: 1, archiveNote: 1 } });
  await audit({ actor: a.id, action: "expert.unarchived", object: id, after: { status: e.status } });
  const can = e.status === "suspended" ? " They're still suspended; restore or reactivate them to let them sign in." : " They can sign in again.";
  return ok(`${e.fullName || "The profile"} is back in the lists.${can}`);
}

/**
 * Super admin: delete an archived test profile for good, with its documents, files,
 * codes and sign-ins. Refused when money or customers are attached to it.
 */
export async function deleteExpertPermanently(id: string, confirm: string, bookings?: "keep" | "delete"): Promise<ActionResult> {
  const a = await guard("super_admin");
  if (!isAdmin(a)) return a;
  const e = await expertById(id);
  if (!e) return fail("Expert not found.");
  if (!e.archivedAt) return fail("Archive the profile first.");
  const expected = (e.fullName || "DELETE").trim();
  if (confirm.trim().toLowerCase() !== expected.toLowerCase()) return fail(`Type ${expected} exactly to confirm.`);
  const m = await import("./models");
  const { bookingCounts, detachBookings, deleteBookings } = await import("./consultations");
  const [orders, payouts, calls] = await Promise.all([m.OrderModel.countDocuments({ expertId: id }), m.PayoutModel.countDocuments({ expertId: id }), bookingCounts(id)]);
  const blockers = [orders ? `${orders} order${orders === 1 ? "" : "s"}` : "", payouts ? `${payouts} payout${payouts === 1 ? "" : "s"}` : ""].filter(Boolean);
  if (blockers.length) return fail(`Can't delete: ${blockers.join(" and ")} recorded against this profile. Keep it archived instead.`);
  if (calls.upcoming + calls.past && !bookings) return fail("They have consultation bookings: choose whether to keep or delete them.");

  const { deleteExpertCodes } = await import("./shopify-discounts");
  const codes = await deleteExpertCodes(id);
  if (!codes.ok) return fail(`Couldn't remove their code from Shopify (${codes.error}). Nothing was deleted; try again.`);

  const { deleteFile } = await import("./files");
  const [docs, content, withPhoto, plans] = await Promise.all([
    m.DocumentModel.find({ expertId: id }).lean<StoredFileDoc[]>(),
    m.ContentModel.find({ expertId: id }, { file: 1 }).lean<{ file?: StoredFileDoc }[]>(),
    ExpertModel.findById(id).select("+photo").lean<{ photo?: StoredFileDoc }>(),
    m.PlanModel.find({ customFor: id }, { _id: 1 }).lean<{ _id: string }[]>(),
  ]);
  for (const f of [...docs, ...content.map((c) => c.file), withPhoto?.photo]) await deleteFile(f as never);
  const planIds = plans.map((p) => p._id);
  let bookingNote = "";
  if (calls.upcoming + calls.past) {
    if (bookings === "delete") {
      const n = await deleteBookings(id);
      bookingNote = ` ${n} booking${n === 1 ? " was" : "s were"} deleted too.`;
    } else {
      const k = await detachBookings(id, e.fullName || "Deleted expert");
      bookingNote = k.upcoming ? ` ${k.upcoming} upcoming booking${k.upcoming === 1 ? " is" : "s are"} back in the Consultation queue to assign to another expert.` : " Their past bookings are kept, marked expert removed.";
    }
  }
  await Promise.all([
    m.DocumentModel.deleteMany({ expertId: id }),
    m.ContentModel.deleteMany({ expertId: id }),
    m.AcceptanceModel.deleteMany({ expertId: id }),
    m.RecommendationModel.deleteMany({ expertId: id }),
    m.SupportModel.deleteMany({ expertId: id }),
    m.NotificationModel.deleteMany({ expertId: id }),
    m.SessionModel.deleteMany({ expertId: id }),
    m.TokenModel.deleteMany({ subjectId: id }),
    m.PlanVersionModel.deleteMany({ planId: { $in: planIds } }),
    m.PlanModel.deleteMany({ _id: { $in: planIds } }),
  ]);
  await ExpertModel.deleteOne({ _id: id });
  // The audit trail keeps the fact, not the person's details.
  await audit({ actor: a.id, action: "expert.deleted", object: id, before: { status: e.status, archivedAt: e.archivedAt, phoneLast4: e.phone.slice(-4) }, after: { bookings: bookings ?? "none", ...calls } });
  return ok(`${e.fullName || "The profile"} was deleted permanently.${bookingNote}`);
}

type StoredFileDoc = { fileId?: unknown; storage?: { provider?: string; publicId?: string; resourceType?: string } };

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
  const { releaseHeldWelcome } = await import("./welcome");
  const sent = await releaseHeldWelcome(expertId);
  return ok(`${code} marked as created in Shopify.${sent ? " The held welcome message has been sent." : ""}`);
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
  if (!r.configured) return fail("Automatic codes are off or Shopify isn't connected. Create the code in Shopify by hand, then tick it off here.");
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

const planSchema = z.object({
  id: z.string().optional(),
  customFor: z.string().optional(),
  name: z.string().trim().min(3).max(80),
  note: z.string().trim().max(300).optional(),
  terms: z.string().trim().max(10_000, "Keep plan terms under 10,000 characters.").optional(),
}).extend(sharedTermsSchema.shape);

export async function savePlan(form: FormData): Promise<ActionResult> {
  const raw = Object.fromEntries(form) as Record<string, string>;
  const p = planSchema.safeParse({
    ...raw,
    id: raw.id || undefined,
    customFor: raw.customFor || undefined,
    note: raw.note || undefined,
    terms: raw.terms || undefined,
  });
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the plan.");
  const v = p.data;
  // The standard plan is super-admin only; a plan for one expert can be adjusted by any admin until they're approved.
  let role: Role = "super_admin";
  let openOwner = false;
  if (v.customFor) {
    const owner = await ExpertModel.findById(v.customFor, { status: 1 }).lean<{ status: string }>();
    if (!owner) return fail("Expert not found.");
    openOwner = ["draft", "under_review", "changes_requested"].includes(owner.status);
    role = openOwner ? "admin" : "super_admin";
  }
  const a = await guard(role);
  if (!isAdmin(a)) return a.ok === false && v.customFor ? fail("This expert is approved, so their commercials are locked. Only a super admin can change them.") : a;
  const products = productsFrom(form);
  if (typeof products === "string") return fail(products);
  if (!products.length && !v.note) return fail("Include at least one product, or add a note for non-commission terms.");
  const body = {
    name: v.name,
    categories: [],
    customFor: v.customFor,
    note: v.note,
    terms: v.terms ?? "",
    products,
    payoutFrequency: "monthly" as const,
    ...legacyFields(products),
    customerDiscountPercent: v.customerDiscountPercent,
    holdDays: v.holdDays,
    minPayout: v.minPayout,
  };
  if (v.id) {
    const before = await PlanModel.findById(v.id).lean<Record<string, unknown> & { version?: number; terms?: string; termsVersion?: number; customerDiscountPercent?: number }>();
    if (!before) return fail("Plan not found.");
    const version = (before.version ?? 1) + 1;
    const termsChanged = (before.terms ?? "").trim() !== body.terms;
    const termsVersion = termsChanged && body.terms ? (before.termsVersion ?? 0) + 1 : (before.termsVersion ?? (body.terms ? 1 : 0));
    await PlanVersionModel.create({ _id: newId("plv"), planId: v.id, version: before.version ?? 1, plan: before, changedBy: a.id, changedAt: new Date() });
    await PlanModel.updateOne({ _id: v.id }, { $set: { ...body, version, termsVersion } });
    await audit({ actor: a.id, action: "plan.updated", object: v.id, before, after: { ...body, version, termsVersion } });
    // An applicant agreed to the terms as they were: they accept again before approval.
    if (openOwner && v.customFor) {
      const r = await ExpertModel.updateOne({ _id: v.customFor, agreementVersion: { $exists: true } }, { $unset: { agreementVersion: 1, agreementAcceptedAt: 1, planTerms: 1, acceptedPlan: 1 } });
      if (r.modifiedCount) return ok(`${v.name} saved. The expert accepted the earlier terms, so they need to accept these: use Request changes to send the application back to them.`);
    }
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
  // New plans are only ever the standard one (plans for one expert are copies made from their page).
  if (v.customFor) return fail("Use Adjust for this expert on their page.");
  if (await PlanModel.exists({ _id: STANDARD_PLAN_ID })) return fail("The standard commercials already exist. Edit them instead.");
  await PlanModel.create({ _id: STANDARD_PLAN_ID, ...body, version: 1, termsVersion: body.terms ? 1 : 0 });
  await audit({ actor: a.id, action: "plan.created", object: STANDARD_PLAN_ID, after: body });
  await refreshProposedCodes(STANDARD_PLAN_ID);
  return ok(`${v.name} set as the standard commercials. New experts start from them.`);
}

/**
 * FUYL changes one expert's commercials from their profile. The values are
 * kept on that expert only (never shown as a plan). While the application is
 * open, the expert hasn't agreed to these numbers: their acceptance is
 * cleared and the application goes back to them, listing what changed, to
 * accept. Once approved, a super admin's change applies to new orders.
 */
export async function editExpertCommercials(expertId: string, form: FormData): Promise<ActionResult> {
  await connectDB();
  const e = await ExpertModel.findById(expertId).lean<Expert & { _id: string }>();
  if (!e) return fail("Expert not found.");
  const open = ["draft", "under_review", "changes_requested"].includes(e.status);
  const a = await guard(open ? "admin" : "super_admin");
  if (!isAdmin(a)) return open ? a : fail("This expert is approved, so their commercials are locked. Only a super admin can change them.");
  const shared = sharedTermsSchema.safeParse(Object.fromEntries(form));
  if (!shared.success) return fail(shared.error.issues[0]?.message ?? "Check the values.");
  const products = productsFrom(form);
  if (typeof products === "string") return fail(products);
  if (!products.length) return fail("Include at least one product.");
  const note = String(form.get("note") ?? "").trim().slice(0, 1000);

  const currentDoc = await PlanModel.findById(e.commissionPlanId ?? STANDARD_PLAN_ID).lean();
  if (!currentDoc) return fail("There are no standard commercials yet. Set them up in Commission plans first.");
  const current = plain<CommissionPlan>(currentDoc);
  const body = { products, payoutFrequency: "monthly" as const, ...legacyFields(products), ...shared.data };
  const changes = planChanges(current, { ...current, ...body });
  if (!changes.length) return ok("Nothing changed.");

  const own = current.customFor === expertId;
  let planId = current.id;
  if (own) {
    await PlanVersionModel.create({ _id: newId("plv"), planId, version: current.version ?? 1, plan: currentDoc, changedBy: a.id, changedAt: new Date() });
    await PlanModel.updateOne({ _id: planId }, { $set: { ...body, version: (current.version ?? 1) + 1, adjustedAt: new Date() }, $unset: { proposedAt: 1 } });
  } else {
    planId = newId("plan");
    const { id: _old, proposedAt: _p, adjustedAt: _a, ...rest } = current;
    void _old;
    void _p;
    void _a;
    await PlanModel.create({ ...rest, ...body, _id: planId, name: `${current.name} (${e.fullName || "expert"})`.slice(0, 80), categories: [], customFor: expertId, basePlanId: current.id, version: 1, adjustedAt: new Date() });
    await ExpertModel.updateOne({ _id: expertId }, { $set: { commissionPlanId: planId } });
  }
  await audit({ actor: a.id, action: "expert.commercials_edited", object: expertId, before: { planId: current.id, plan: currentDoc }, after: { planId, ...body, note } });

  if (!open) {
    if (current.customerDiscountPercent !== body.customerDiscountPercent) await syncExpertCodes(expertId);
    return ok(`Saved. ${e.fullName}'s new commercials apply to new orders; earlier orders keep their commission.`);
  }
  await ExpertModel.updateOne({ _id: expertId }, { $unset: { agreementVersion: 1, agreementAcceptedAt: 1, planTerms: 1, acceptedPlan: 1 } });
  await refreshProposedCode(expertId);
  if (e.status === "draft") return ok("Saved. They haven't sent their application yet, so they'll see these commercials when they accept.");
  const reviewNote = `FUYL updated your commission: ${changes.join("; ")}.${note ? ` ${note}` : ""} Please check it and accept the agreement again.`.slice(0, 1000);
  await ExpertModel.updateOne({ _id: expertId }, { $set: { status: "changes_requested", reviewNote } });
  await audit({ actor: a.id, action: "expert.changes_requested", object: expertId, after: { note: reviewNote } });
  const v = { name: e.fullName.split(" ")[0], note: reviewNote, portalLink: appUrl("/join") };
  await notify("expert.changes_requested.whatsapp", e.phone, v, { expertId });
  await notify("expert.changes_requested.email", e.email, v, { expertId });
  return ok("Saved and sent back to the expert to check and accept.");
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
  supportWhatsapp: z.string().trim().optional(),
  expertsSeeFeedbackComments: z.boolean(),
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
  const p = settingsSchema.safeParse({ ...Object.fromEntries(form), shopifyAutoCodes: form.get("shopifyAutoCodes") === "on", expertsSeeFeedbackComments: form.get("expertsSeeFeedbackComments") === "on" });
  if (!p.success) return fail(`${p.error.issues[0]?.path.join(".")}: ${p.error.issues[0]?.message}`);
  const phone = p.data.adminAlertPhone ? toE164(p.data.adminAlertPhone) : "";
  if (phone === null) return fail("The alert phone must be a 10-digit Indian mobile number.");
  const wa = p.data.supportWhatsapp ? toE164(p.data.supportWhatsapp) : "";
  if (wa === null) return fail("The WhatsApp number for experts must be a 10-digit Indian mobile number.");
  const value: Settings = { ...DEFAULT_SETTINGS, ...p.data, adminAlertEmail: p.data.adminAlertEmail || undefined, adminAlertPhone: phone || undefined, supportWhatsapp: wa || undefined };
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

/* ----------------------------- Shopify orders ----------------------------- */

/** Pull recent Shopify orders into the portal, crediting any the webhook missed. */
export async function syncShopifyOrdersAction(days: number): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  const r = await syncShopifyOrders({ days: [7, 30, 60].includes(days) ? days : 60, actor: a.id });
  if (!r.ok) return fail(r.error ?? "The sync didn't finish.");
  const parts = [`Read ${r.seen} Shopify order${r.seen === 1 ? "" : "s"}`, `${r.added} new in the portal (${r.credited} credited to an expert)`, `${r.updated} moved to delivered or returned`];
  return ok(`${parts.join("; ")}.${r.limited ? " Shopify didn't share customer details, so orders were matched on codes and links only." : ""}`);
}
