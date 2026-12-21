import "server-only";
import type { ConsultationRequest, ConsultationStatus, Expert, Goal } from "@/lib/domain/types";
import { GOAL_LABEL, longDate, time12 } from "@/lib/format";
import { openSlotsForExpert } from "@/lib/slots";
import { istDate } from "@/lib/time";
import { audit } from "./audit";
import { calendarConfigured, cancelEvent, createEvent } from "./calendar";
import { randomToken, sha256 } from "./crypto";
import { connectDB } from "./db";
import { env } from "./env";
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

/** Is this expert free for the request's slot (ignoring the request itself)? */
export async function expertFreeAt(expert: Expert, slotStart: string, ignoreId?: string): Promise<boolean> {
  const day = istDate(slotStart);
  const theirs = plainAll<ConsultationRequest>(
    await RequestModel.find({
      expertId: expert.id,
      _id: { $ne: ignoreId },
      slotStart: { $gte: new Date(Date.parse(slotStart) - 2 * 86_400_000), $lte: new Date(Date.parse(slotStart) + 2 * 86_400_000) },
    }).lean(),
  );
  const times = openSlotsForExpert(expert.availability, day, theirs, new Date(0));
  return times.some((t) => new Date(`${day}T${t}:00+05:30`).toISOString() === new Date(slotStart).toISOString());
}

export async function assignExpert(id: string, expertId: string, actor: string, force = false): Promise<Result> {
  const r = await loadRequest(id);
  if (!r) return { ok: false, error: "Request not found." };
  if (!OPEN.includes(r.status)) return { ok: false, error: `This request is ${r.status.replace("_", " ")}.` };
  if (r.expertId === expertId) return { ok: false, error: "That expert is already assigned." };
  const e = await loadExpert(expertId);
  if (!e || e.status !== "active" || !e.consultationsOptIn) return { ok: false, error: "That expert isn't taking Free Consultations." };
  if (!force && !(await expertFreeAt(e, r.slotStart, r.id))) return { ok: false, error: `${e.fullName} isn't free at that time. Tick "assign anyway" if you've checked with them.` };

  const previous = await loadExpert(r.expertId);
  if (r.status === "confirmed" && previous) await unconfirm(r, previous, `FUYL moved this consultation to another expert.`);
  await RequestModel.updateOne(
    { _id: id },
    { $set: { expertId, assignedAt: new Date(), status: previous ? "reassigned" : "requested" }, $unset: { meetLink: 1, confirmedAt: 1, calendarEventId: 1 } },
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

  let meetLink = manualLink?.trim() || undefined;
  let calendarEventId: string | undefined;
  if (calendarConfigured()) {
    try {
      const ev = await createEvent({
        requestId: r.id,
        summary: `FUYL Free Consultation: ${r.visitor.name} with ${e.fullName}`,
        description: `20-minute Free Consultation.\nGoals: ${varsFor(r).goals}. Language: ${r.visitor.language}.${r.mode === "phone" ? `\nPhone call: ${e.fullName} calls ${r.visitor.name}.` : ""}`,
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
  if (r.mode === "video" && !meetLink) return { ok: false, error: "Add a meeting link (Google Calendar isn't connected)." };
  if (meetLink && !/^https:\/\/\S+$/.test(meetLink)) return { ok: false, error: "The meeting link must start with https://" };

  const res = await RequestModel.updateOne(
    { _id: id, status: { $in: ["requested", "reassigned"] } },
    { $set: { status: "confirmed", confirmedAt: new Date(), meetLink, calendarEventId }, $unset: { holdReleasedAt: 1 } },
  );
  if (!res.modifiedCount) return { ok: false, error: "Someone else just changed this request. Reload and try again." };
  await audit({ actor, action: "consultation.confirmed", object: id, after: { expertId: e.id, meetLink: Boolean(meetLink), calendar: Boolean(calendarEventId) } });

  const v = { ...varsFor({ ...r, meetLink }, e), name: r.visitor.name.split(" ")[0] };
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

  if (r.status === "confirmed") await unconfirm(r, e, "FUYL is offering the visitor a new time.");
  const token = randomToken(24);
  await TokenModel.deleteMany({ kind: "proposal", subjectId: id });
  await TokenModel.create({ _id: sha256(token), kind: "proposal", subjectId: id, data: { start: newStart.toISOString() }, expiresAt: new Date(newStart.getTime()) });
  await RequestModel.updateOne(
    { _id: id },
    { $set: { status: "rescheduled", proposedSlotStart: newStart }, $unset: { meetLink: 1, confirmedAt: 1, calendarEventId: 1 } },
  );
  const v = { ...varsFor(r, e, newStart.toISOString()), oldTime: `${time12(r.slotStart)} on ${longDate(r.slotStart)}`, acceptLink: appUrl(`/booking/${token}`) };
  await notify("visitor.new_time.whatsapp", r.visitor.phone, v, { requestId: id });
  await audit({ actor, action: "consultation.new_time_proposed", object: id, before: { slotStart: r.slotStart }, after: { proposed: newStart.toISOString() } });
  return { ok: true, message: "New time sent to the visitor on WhatsApp." };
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
  await RequestModel.updateOne(
    { _id: r.id },
    {
      $set: { slotStart: new Date(r.proposedSlotStart!), status: "requested", holdUntil: new Date(Date.now() + settings.holdHours * 3_600_000) },
      $unset: { proposedSlotStart: 1, holdReleasedAt: 1 },
    },
  );
  await audit({ actor: "visitor", action: "consultation.new_time_accepted", object: r.id, after: { slotStart: r.proposedSlotStart } });
  // FUYL agreed the new time with the expert before offering it, so confirm straight away when possible.
  const c = await confirmRequest(r.id, "visitor");
  if (!c.ok) await alertAdmins("new_request", { ...varsFor({ ...r, slotStart: r.proposedSlotStart! }), holdUntil: "soon" }, r.id);
  return { ok: true, message: c.ok ? "You're confirmed! Your link is on its way on WhatsApp and email." : "Thanks! FUYL will confirm the new time shortly." };
}

/* ------------------------------- Outcome ---------------------------------- */

/** After an expert marks a consultation completed: thank the visitor and share the expert's code. */
export async function onCompleted(id: string) {
  const r = await loadRequest(id);
  if (!r?.expertId) return;
  const e = await loadExpert(r.expertId);
  if (!e?.code || !e.refSlug) return;
  const plan = e.commissionPlanId ? await PlanModel.findById(e.commissionPlanId, { customerDiscountPercent: 1 }).lean<{ customerDiscountPercent: number }>() : null;
  await notify(
    "visitor.feedback.whatsapp",
    r.visitor.phone,
    {
      ...varsFor(r, e),
      feedbackLink: appUrl(`/feedback/${r.id}`),
      code: e.code,
      discount: plan?.customerDiscountPercent ?? 10,
      link: `${env().STORE_URL}/?ref=${e.refSlug}`,
    },
    { requestId: id, expertId: e.id },
  );
}
