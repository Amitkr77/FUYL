import "server-only";
import type { ConsultationRequest, ConsultationStatus, Expert, Goal } from "@/lib/domain/types";
import { LOW_RATING, TAG_LABEL } from "@/lib/feedback";
import { GOAL_LABEL, longDate, time12 } from "@/lib/format";
import { clashes, expertCanTake } from "@/lib/slots";
import { audit } from "./audit";
import { calendarReady, cancelEvent, createEvent } from "./calendar";
import { randomToken, sha256 } from "./crypto";
import { connectDB } from "./db";
import { assessmentLink, env, shareLink } from "./env";
import { notify } from "./messaging";
import { AdminModel, ExpertModel, PlanModel, RequestModel, TokenModel } from "./models";
import { plain, plainAll } from "./serialize";
import { getSettings } from "./settings";

/**
 * The Free Consultation workflow (spec Module 3): FUYL assigns an expert,
 * confirms with them, and only then are visitor, expert and admin notified.
 * Shared by admin actions, the visitor's "new time" link and the cron job.
 */

export type Result = { ok: true; message?: string } | { ok: false; error: string };

const appUrl = (path: string) => new URL(path, env().APP_URL).toString();
const OPEN: ConsultationStatus[] = ["requested", "reassigned", "rescheduled", "confirmed"];

export async function loadRequest(id: string): Promise<ConsultationRequest | null> {
  await connectDB();
  const r = await RequestModel.findById(id).lean();
  return r ? plain<ConsultationRequest>(r) : null;
}

async function loadExpert(id?: string): Promise<Expert | null> {
  if (!id) return null;
  const e = await ExpertModel.findById(id).lean();
  return e ? plain<Expert>(e) : null;
}

/** Template variables describing a consultation. */
export function varsFor(r: ConsultationRequest, e?: Expert | null, slotStart = r.slotStart) {
  return {
    name: r.visitor.name.split(" ")[0],
    visitorName: r.visitor.name,
    date: longDate(slotStart),
    time: time12(slotStart),
    goals: r.visitor.goals.map((g: Goal) => GOAL_LABEL[g]).join(", "),
    language: r.visitor.language,
    expertName: e?.displayName || e?.fullName || "your FUYL expert",
    meetLink: r.meetLink || (r.mode === "phone" ? "Your expert will call you" : ""),
    queueLink: appUrl(`/admin/queue?focus=${r.id}`),
    portalLink: appUrl("/consultations"),
    bookLink: appUrl("/book"),
    helpLink: appUrl(`/help?ref=${r.id}`),
    assessmentLink: assessmentLink("consultation_email"),
  };
}

/** People who get admin alerts: the configured contact, else every active admin. */
export async function adminRecipients(): Promise<{ phones: string[]; emails: string[] }> {
  const s = await getSettings();
  if (s.adminAlertEmail || s.adminAlertPhone) return { phones: s.adminAlertPhone ? [s.adminAlertPhone] : [], emails: s.adminAlertEmail ? [s.adminAlertEmail] : [] };
  const admins = await AdminModel.find({ active: true }).lean<{ phone: string; email?: string }[]>();
  return { phones: admins.map((a) => a.phone), emails: admins.map((a) => a.email).filter(Boolean) as string[] };
}

export async function alertAdmins(template: "new_request" | "confirmed" | "cancelled" | "hold_expired", vars: Record<string, string>, requestId?: string) {
  const { phones, emails } = await adminRecipients();
  const hasWa = template === "new_request" || template === "hold_expired";
  for (const p of hasWa ? phones : []) await notify(`admin.${template}.whatsapp`, p, vars, { requestId });
  for (const m of emails) await notify(`admin.${template}.email`, m, vars, { requestId });
}

/* ------------------------------ New request ------------------------------- */

export async function onRequestCreated(id: string) {
  const r = await loadRequest(id);
  if (!r) return;
  const s = await getSettings();
  const v = { ...varsFor(r), confirmWithin: s.confirmWithin, holdUntil: r.holdUntil ? `${time12(r.holdUntil)}, ${longDate(r.holdUntil)}` : "" };
  await notify("visitor.request_received.whatsapp", r.visitor.phone, v, { requestId: id });
  await notify("visitor.request_received.email", r.visitor.email, v, { requestId: id });
  await alertAdmins("new_request", v, id);
}

/* ------------------------------- Assign ----------------------------------- */

/**
 * Is this expert free for a call at `slotStart` (ignoring the request itself)?
 * The slot must be in their schedule and clear of their other calls, including
 * a new time they're waiting on a visitor to accept.
 */
export async function expertFreeAt(expert: Expert, slotStart: string, ignoreId?: string, { scheduleMatters = true } = {}): Promise<boolean> {
  const at = Date.parse(slotStart);
  const near = { $gte: new Date(at - 2 * 86_400_000), $lte: new Date(at + 2 * 86_400_000) };
  const theirs = plainAll<ConsultationRequest>(
    await RequestModel.find({ expertId: expert.id, _id: { $ne: ignoreId }, $or: [{ slotStart: near }, { proposedSlotStart: near }] }).lean(),
  );
  // Once FUYL has placed a call (possibly "assign anyway", outside the expert's hours), only clashes matter.
  return scheduleMatters ? expertCanTake(expert.availability, slotStart, theirs) : !clashes(expert.availability, slotStart, theirs);
}

export async function assignExpert(id: string, expertId: string, actor: string, force = false): Promise<Result> {
  const r = await loadRequest(id);
  if (!r) return { ok: false, error: "Request not found." };
  if (!OPEN.includes(r.status)) return { ok: false, error: `This request is ${r.status.replace("_", " ")}.` };
  if (r.expertId === expertId) return { ok: false, error: "That expert is already assigned." };
  if (r.status === "rescheduled") return { ok: false, error: "The visitor hasn't answered the new time yet. Wait for them, or cancel and book again." };
  const e = await loadExpert(expertId);
  if (!e || e.status !== "active" || !e.consultationsOptIn) return { ok: false, error: "That expert isn't taking Free Consultations." };
  if (!force && !(await expertFreeAt(e, r.slotStart, r.id))) return { ok: false, error: `${e.fullName} isn't free at that time. Tick "assign anyway" if you've checked with them.` };

  const previous = await loadExpert(r.expertId);
  if (r.status === "confirmed" && previous) await unconfirm(r, previous, `FUYL moved this consultation to another expert.`);
  await RequestModel.updateOne(
    { _id: id },
    { $set: { expertId, assignedAt: new Date(), status: previous ? "reassigned" : "requested" }, $unset: { meetLink: 1, confirmedAt: 1, calendarEventId: 1, remindersSent: 1 } },
  );
  await audit({ actor, action: previous ? "consultation.reassigned" : "consultation.assigned", object: id, before: { expertId: r.expertId }, after: { expertId } });
  return { ok: true, message: `Assigned to ${e.fullName}. Confirm once they've agreed.` };
}

/* ------------------------------- Confirm ---------------------------------- */

export async function confirmRequest(id: string, actor: string, manualLink?: string): Promise<Result> {
  const r = await loadRequest(id);
  if (!r) return { ok: false, error: "Request not found." };
  if (!["requested", "reassigned"].includes(r.status)) return { ok: false, error: `This request is ${r.status.replace("_", " ")}.` };
  if (!r.expertId) return { ok: false, error: "Assign an expert first." };
  if (Date.parse(r.slotStart) < Date.now()) return { ok: false, error: "This slot has passed. Propose a new time instead." };
  const e = await loadExpert(r.expertId);
  if (!e) return { ok: false, error: "The assigned expert no longer exists." };
  if (e.status !== "active") return { ok: false, error: `${e.fullName} is ${e.status}, so can't take this call. Reassign it to another expert.` };
  // The slot may have been offered to someone else since (for example after the hold lapsed).
  if (!(await expertFreeAt(e, r.slotStart, r.id, { scheduleMatters: false }))) {
    return { ok: false, error: `${e.fullName} already has another call at that time. Assign another expert or propose a new time.` };
  }

  let meetLink = manualLink?.trim() || undefined;
  if (meetLink && !/^https:\/\/\S+$/.test(meetLink)) return { ok: false, error: "The meeting link must start with https://" };
  const calendar = await calendarReady();
  if (r.mode === "video" && !meetLink && !calendar) return { ok: false, error: "Add a meeting link. Google Calendar isn't connected, so FUYL can't create one." };

  let calendarEventId: string | undefined;
  if (calendar) {
    try {
      const ev = await createEvent({
        // A fresh id per attempt: Google ignores a Meet request id it has seen before.
        requestId: `${r.id}-${Date.now()}`,
        summary: `FUYL Free Consultation: ${r.visitor.name} with ${e.fullName}`,
        description: `20-minute Free Consultation.\nGoals: ${varsFor(r).goals}. Language: ${r.visitor.language}.${r.mode === "phone" ? `\nPhone call: ${e.fullName} calls ${r.visitor.name}.` : ""}${meetLink ? `\nJoin: ${meetLink}` : ""}`,
        location: meetLink,
        start: new Date(r.slotStart),
        minutes: 20,
        attendees: [r.visitor.email, e.email],
        meet: r.mode === "video" && !meetLink,
      });
      calendarEventId = ev.eventId;
      meetLink ??= ev.meetLink;
    } catch (err) {
      console.error("[calendar] create failed", err);
      if (r.mode === "video" && !meetLink) return { ok: false, error: `Google Calendar failed (${err instanceof Error ? err.message : "error"}). Paste a meeting link to confirm without it.` };
    }
  }
  const dropEvent = async () => {
    if (calendarEventId) await cancelEvent(calendarEventId).catch((err) => console.error("[calendar] cancel failed", err));
  };
  if (r.mode === "video" && !meetLink) {
    await dropEvent();
    return { ok: false, error: "Google created the invite without a Meet link. Paste a meeting link to confirm." };
  }

  const res = await RequestModel.updateOne(
    { _id: id, status: { $in: ["requested", "reassigned"] } },
    { $set: { status: "confirmed", confirmedAt: new Date(), meetLink, calendarEventId }, $unset: { holdReleasedAt: 1 } },
  );
  if (!res.modifiedCount) {
    await dropEvent();
    return { ok: false, error: "Someone else just changed this request. Reload and try again." };
  }
  await audit({ actor, action: "consultation.confirmed", object: id, after: { expertId: e.id, meetLink: Boolean(meetLink), calendar: Boolean(calendarEventId) } });

  const v = {
    ...varsFor({ ...r, meetLink }, e),
    name: r.visitor.name.split(" ")[0],
    inviteLine: calendarEventId ? "A calendar invite is on its way." : "Add it to your calendar so you don't miss it.",
  };
  await notify("visitor.confirmed.whatsapp", r.visitor.phone, v, { requestId: id });
  await notify("visitor.confirmed.email", r.visitor.email, v, { requestId: id });
  const ev = { ...v, name: e.fullName.split(" ")[0] };
  await notify("expert.confirmed.whatsapp", e.phone, ev, { requestId: id, expertId: e.id });
  await notify("expert.confirmed.email", e.email, ev, { requestId: id, expertId: e.id });
  await alertAdmins("confirmed", v, id);
  return { ok: true, message: `Confirmed with ${e.fullName}. Everyone has been notified.` };
}

/** Undo a confirmation: remove the calendar event and tell the expert. */
async function unconfirm(r: ConsultationRequest, e: Expert, reason: string) {
  if (r.calendarEventId) await cancelEvent(r.calendarEventId).catch((err) => console.error("[calendar] cancel failed", err));
  const v = { ...varsFor(r, e), name: e.fullName.split(" ")[0], reason };
  await notify("expert.cancelled.whatsapp", e.phone, v, { requestId: r.id, expertId: e.id });
  await notify("expert.cancelled.email", e.email, v, { requestId: r.id, expertId: e.id });
}

/* ------------------------- Deleting a test expert -------------------------- */

/** Bookings of an expert whose profile is being deleted: how many are still to happen, how many are over. */
export async function bookingCounts(expertId: string): Promise<{ upcoming: number; past: number }> {
  const [upcoming, all] = await Promise.all([RequestModel.countDocuments({ expertId, status: { $in: OPEN } }), RequestModel.countDocuments({ expertId })]);
  return { upcoming, past: all - upcoming };
}

/**
 * Keep the bookings without the expert: ones still to happen go back to the queue to be assigned
 * to another expert; finished ones stay as the customer's record, marked "expert removed".
 */
export async function detachBookings(expertId: string, name: string): Promise<{ upcoming: number; past: number }> {
  const open = plainAll<ConsultationRequest>(await RequestModel.find({ expertId, status: { $in: OPEN } }).lean());
  for (const r of open) if (r.calendarEventId) await cancelEvent(r.calendarEventId).catch((err) => console.error("[calendar] cancel failed", err));
  const up = await RequestModel.updateMany(
    { expertId, status: { $in: OPEN } },
    { $set: { status: "requested", removedExpertName: name }, $unset: { expertId: 1, assignedAt: 1, meetLink: 1, confirmedAt: 1, calendarEventId: 1, remindersSent: 1, proposedSlotStart: 1 } },
  );
  const past = await RequestModel.updateMany({ expertId }, { $set: { removedExpertName: name }, $unset: { expertId: 1 } });
  return { upcoming: up.modifiedCount, past: past.modifiedCount };
}

/** Delete the bookings too (test bookings). Calendar invites for ones still to happen are cancelled. */
export async function deleteBookings(expertId: string): Promise<number> {
  const open = plainAll<ConsultationRequest>(await RequestModel.find({ expertId, status: { $in: OPEN } }).lean());
  for (const r of open) if (r.calendarEventId) await cancelEvent(r.calendarEventId).catch((err) => console.error("[calendar] cancel failed", err));
  return (await RequestModel.deleteMany({ expertId })).deletedCount;
}

/* ------------------------------- Cancel ----------------------------------- */

export async function cancelRequest(id: string, actor: string, reason: string): Promise<Result> {
  const r = await loadRequest(id);
  if (!r) return { ok: false, error: "Request not found." };
  if (!OPEN.includes(r.status)) return { ok: false, error: `This request is already ${r.status.replace("_", " ")}.` };
  const clean = reason.trim().slice(0, 300);
  if (clean.length < 3) return { ok: false, error: "Give a reason; the visitor sees it." };
  const e = await loadExpert(r.expertId);
  await RequestModel.updateOne({ _id: id }, { $set: { status: "cancelled", cancelReason: clean }, $unset: { proposedSlotStart: 1 } });
  await TokenModel.deleteMany({ kind: "proposal", subjectId: id });
  if (e && r.status === "confirmed") await unconfirm(r, e, clean);
  const v = { ...varsFor(r, e), reason: clean };
  await notify("visitor.cancelled.whatsapp", r.visitor.phone, v, { requestId: id });
  await notify("visitor.cancelled.email", r.visitor.email, v, { requestId: id });
  await alertAdmins("cancelled", v, id);
  await audit({ actor, action: "consultation.cancelled", object: id, before: { status: r.status }, after: { reason: clean } });
  return { ok: true, message: "Cancelled. The visitor has been told." };
}

/* ---------------------------- Propose new time ---------------------------- */

export async function proposeTime(id: string, actor: string, newStart: Date): Promise<Result> {
  const r = await loadRequest(id);
  if (!r) return { ok: false, error: "Request not found." };
  if (!OPEN.includes(r.status)) return { ok: false, error: `This request is ${r.status.replace("_", " ")}.` };
  if (!r.expertId) return { ok: false, error: "Assign the expert who can take the new time first." };
  if (newStart.getTime() < Date.now() + 30 * 60_000) return { ok: false, error: "Pick a time at least 30 minutes from now." };
  const e = await loadExpert(r.expertId);
  if (!e) return { ok: false, error: "Expert not found." };

  if (!(await expertFreeAt(e, newStart.toISOString(), r.id, { scheduleMatters: false }))) {
    return { ok: false, error: `${e.fullName} already has another call at that time. Pick another time.` };
  }
  if (r.status === "confirmed") await unconfirm(r, e, "FUYL is offering the visitor a new time.");
  // A pasted meeting room stays valid at the new time; a calendar-made Meet link goes with its cancelled event.
  const keepLink = r.meetLink && !r.calendarEventId;
  const token = randomToken(24);
  await TokenModel.deleteMany({ kind: "proposal", subjectId: id });
  await TokenModel.create({ _id: sha256(token), kind: "proposal", subjectId: id, data: { start: newStart.toISOString() }, expiresAt: new Date(newStart.getTime()) });
  await RequestModel.updateOne(
    { _id: id },
    { $set: { status: "rescheduled", proposedSlotStart: newStart }, $unset: { ...(keepLink ? {} : { meetLink: 1 }), confirmedAt: 1, calendarEventId: 1, remindersSent: 1 } },
  );
  const v = { ...varsFor(r, e, newStart.toISOString()), oldTime: `${time12(r.slotStart)} on ${longDate(r.slotStart)}`, acceptLink: appUrl(`/booking/${token}`) };
  await notify("visitor.new_time.whatsapp", r.visitor.phone, v, { requestId: id });
  await notify("visitor.new_time.email", r.visitor.email, v, { requestId: id });
  await audit({ actor, action: "consultation.new_time_proposed", object: id, before: { slotStart: r.slotStart }, after: { proposed: newStart.toISOString() } });
  return { ok: true, message: "New time sent to the visitor on WhatsApp and email." };
}

export async function proposalByToken(token: string) {
  await connectDB();
  const t = await TokenModel.findOne({ _id: sha256(token), kind: "proposal", expiresAt: { $gt: new Date() }, usedAt: { $exists: false } }).lean();
  if (!t) return null;
  const r = await loadRequest(t.subjectId);
  if (!r || r.status !== "rescheduled" || !r.proposedSlotStart) return null;
  const e = await loadExpert(r.expertId);
  return { tokenId: t._id, request: r, expertName: e?.displayName || e?.fullName || "your FUYL expert" };
}

/** The visitor accepts or declines the new time from their WhatsApp link. */
export async function answerProposal(token: string, accept: boolean): Promise<Result> {
  const p = await proposalByToken(token);
  if (!p) return { ok: false, error: "This link has expired or was already used." };
  const used = await TokenModel.updateOne({ _id: p.tokenId, usedAt: { $exists: false } }, { $set: { usedAt: new Date() } });
  if (!used.modifiedCount) return { ok: false, error: "This link was already used." };
  const r = p.request;
  if (!accept) {
    await RequestModel.updateOne({ _id: r.id }, { $set: { status: "cancelled", cancelReason: "The visitor declined the new time." }, $unset: { proposedSlotStart: 1 } });
    await alertAdmins("cancelled", { ...varsFor(r), reason: "The visitor declined the new time." }, r.id);
    await audit({ actor: "visitor", action: "consultation.new_time_declined", object: r.id });
    return { ok: true, message: "No problem. We've cancelled this request; you can book another time whenever you like." };
  }
  const settings = await getSettings();
  const holdUntil = new Date(Date.now() + settings.holdHours * 3_600_000);
  await RequestModel.updateOne(
    { _id: r.id },
    {
      $set: { slotStart: new Date(r.proposedSlotStart!), status: "requested", holdUntil },
      $unset: { proposedSlotStart: 1, holdReleasedAt: 1, remindersSent: 1 },
    },
  );
  await audit({ actor: "visitor", action: "consultation.new_time_accepted", object: r.id, after: { slotStart: r.proposedSlotStart } });
  // FUYL agreed the new time with the expert before offering it, so confirm straight away when possible,
  // reusing a meeting link FUYL pasted earlier.
  const c = await confirmRequest(r.id, "visitor", r.meetLink);
  if (!c.ok) {
    await alertAdmins("new_request", { ...varsFor({ ...r, slotStart: r.proposedSlotStart! }), holdUntil: `${time12(holdUntil)}, ${longDate(holdUntil)}` }, r.id);
    await audit({ actor: "system", action: "consultation.auto_confirm_failed", object: r.id, after: { reason: c.error } });
  }
  return { ok: true, message: c.ok ? "You're confirmed! Your link is on its way on WhatsApp and email." : "Thanks! FUYL will confirm the new time shortly." };
}

/* ------------------------------- Outcome ---------------------------------- */

/** After an expert marks a consultation completed: thank the visitor, ask for a rating and share the expert's code. */
export async function onCompleted(id: string) {
  const r = await loadRequest(id);
  if (!r?.expertId) return;
  const e = await loadExpert(r.expertId);
  if (!e) return;
  // Thank the visitor once, even if the outcome is changed back and forth.
  const first = await RequestModel.updateOne({ _id: id, thankedAt: { $exists: false } }, { $set: { thankedAt: new Date() } });
  if (!first.modifiedCount) return;
  if (!e.code || !e.refSlug || e.welcomeHeldAt) {
    // No working code to share yet: still ask how the call went.
    await notify("visitor.feedback_ask.whatsapp", r.visitor.phone, { ...varsFor(r, e), feedbackLink: appUrl(`/feedback/${r.id}`) }, { requestId: id, expertId: e.id });
    return;
  }
  const plan = e.commissionPlanId ? await PlanModel.findById(e.commissionPlanId, { customerDiscountPercent: 1 }).lean<{ customerDiscountPercent: number }>() : null;
  await notify(
    "visitor.feedback.whatsapp",
    r.visitor.phone,
    {
      ...varsFor(r, e),
      feedbackLink: appUrl(`/feedback/${r.id}`),
      code: e.code,
      discount: plan?.customerDiscountPercent ?? 10,
      link: shareLink(e.code, e.refSlug),
    },
    { requestId: id, expertId: e.id },
  );
}

/** Feedback a day after the thank-you, once, for customers who haven't rated yet. Returns how many were asked. */
export async function sendFeedbackReminders(now = new Date()) {
  await connectDB();
  const due = plainAll<ConsultationRequest>(
    await RequestModel.find({
      status: "completed",
      thankedAt: { $lte: new Date(now.getTime() - 24 * 3_600_000), $gte: new Date(now.getTime() - 7 * 24 * 3_600_000) },
      "feedback.at": { $exists: false },
      remindersSent: { $ne: "feedback_reminder" },
    })
      .limit(200)
      .lean(),
  );
  let sent = 0;
  for (const r of due) {
    const claim = await RequestModel.updateOne({ _id: r.id, remindersSent: { $ne: "feedback_reminder" } }, { $addToSet: { remindersSent: "feedback_reminder" } });
    if (!claim.modifiedCount) continue;
    const e = await loadExpert(r.expertId);
    await notify("visitor.feedback_ask.whatsapp", r.visitor.phone, { ...varsFor(r, e), feedbackLink: appUrl(`/feedback/${r.id}`) }, { requestId: r.id, expertId: e?.id });
    sent++;
  }
  return sent;
}

/** After a customer rates a call: email the FUYL team when the rating is low. */
export async function onFeedback(id: string) {
  const r = await loadRequest(id);
  if (!r?.feedback || r.feedback.rating > LOW_RATING) return;
  const e = await loadExpert(r.expertId);
  const { emails } = await adminRecipients();
  const vars = {
    ...varsFor(r, e),
    rating: String(r.feedback.rating),
    comment: r.feedback.comment || "(no comment)",
    tags: (r.feedback.tags ?? []).map((t) => TAG_LABEL[t] ?? t).join(", ") || "No tags chosen.",
    visitorPhone: r.visitor.phone,
    feedbackAdminLink: appUrl("/admin/feedback?rating=low"),
  };
  for (const m of emails) await notify("admin.low_rating.email", m, vars, { requestId: id, expertId: e?.id });
}
