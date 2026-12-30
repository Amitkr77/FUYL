"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Availability, BookingRules, ConsultationRequest, DateOverride, Goal, TimeWindow, Weekday } from "@/lib/domain/types";
import { toE164 } from "@/lib/phone";
import { occupies, pooledSlots } from "@/lib/slots";
import { istDate, toMinutes } from "@/lib/time";
import { adminFor } from "./admin-session";
import { REF_RE, matchByPhone, shareWithBooking } from "./assessment-share";
import { audit } from "./audit";
import { onCompleted, onRequestCreated } from "./consultations";
import { env } from "./env";
import { notify } from "./messaging";
import { getSettings } from "./settings";
import { hmac, newId, safeEqualHex } from "./crypto";
import { connectDB } from "./db";
import { ExpertModel, PlanModel, RecommendationModel, RequestModel } from "./models";
import { issueOtp, verifyOtp } from "./otp";
import { poolExperts } from "./queries";
import { rateLimitShared, requestMeta } from "./rate-limit";
import { PRODUCT } from "@/lib/products";
import { plainAll } from "./serialize";
import { requireActiveExpert } from "./session";

/** The visitor's wellness report on a new booking: shared (they ticked it), or found by their phone and offered (offerToken answers it). */
export type BookingReport = { shared: true; takenAt: string; wellness: number } | { shared: false; takenAt: string; wellness: number; offerToken: string };

export type ActionResult = { ok: true; message?: string; devCode?: string; id?: string; report?: BookingReport } | { ok: false; error: string };

const done = (message?: string): ActionResult => {
  revalidatePath("/", "layout");
  return { ok: true, message };
};

/* ------------------------------ Availability ----------------------------- */

/**
 * Read-modify-write an expert's availability: the signed-in expert's own, or,
 * when `asExpertId` is given, any expert's on behalf of a FUYL admin (spec:
 * "Admin can edit any expert's availability on their behalf").
 */
async function withAvailability(fn: (av: Availability) => string | void, message: string, asExpertId?: string): Promise<ActionResult> {
  let target: { id: string; availability: Availability };
  let actor: string;
  if (asExpertId) {
    const a = await adminFor();
    if ("error" in a) return { ok: false, error: a.error };
    await connectDB();
    const doc = await ExpertModel.findById(asExpertId, { availability: 1 }).lean<{ _id: string; availability: Availability }>();
    if (!doc) return { ok: false, error: "Expert not found." };
    target = { id: doc._id, availability: doc.availability };
    actor = a.id;
  } else {
    const e = await requireActiveExpert();
    target = e;
    actor = e.id;
  }
  const av = structuredClone(target.availability);
  const err = fn(av);
  if (err) return { ok: false, error: err };
  await connectDB();
  await ExpertModel.updateOne({ _id: target.id }, { $set: { availability: av } });
  if (asExpertId) await audit({ actor, action: "expert.availability_edited", object: target.id, after: { change: message } });
  return done(message);
}

export async function setAccepting(accepting: boolean, asExpertId?: string): Promise<ActionResult> {
  return withAvailability((av) => {
    av.acceptingConsultations = accepting;
  }, accepting ? "Accepting Free Consultations" : "Free Consultations paused", asExpertId);
}

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const overlapsAny = (w: TimeWindow, others: TimeWindow[]) =>
  others.some((o) => toMinutes(w.start) < toMinutes(o.end) && toMinutes(o.start) < toMinutes(w.end));

export async function addWindow(day: number, start: string, end: string, asExpertId?: string): Promise<ActionResult> {
  if (!z.object({ day: z.number().int().min(0).max(6), start: hhmm, end: hhmm }).safeParse({ day, start, end }).success) {
    return { ok: false, error: "Pick a valid start and end time." };
  }
  if (toMinutes(end) - toMinutes(start) < 20) return { ok: false, error: "A window needs at least 20 minutes." };
  return withAvailability((av) => {
    const list = av.weekly[day as Weekday];
    if (overlapsAny({ start, end }, list)) return "That overlaps hours you already have on this day.";
    list.push({ start, end });
    list.sort((a, b) => a.start.localeCompare(b.start));
  }, "Hours added", asExpertId);
}

export async function removeWindow(day: number, start: string, asExpertId?: string): Promise<ActionResult> {
  if (!Number.isInteger(day) || day < 0 || day > 6) return { ok: false, error: "Unknown day." };
  return withAvailability((av) => {
    av.weekly[day as Weekday] = av.weekly[day as Weekday].filter((w) => w.start !== start);
  }, "Hours removed", asExpertId);
}

const rulesSchema = z.object({
  bufferMinutes: z.union([z.literal(0), z.literal(5), z.literal(10)]),
  maxPerDay: z.number().int().min(1).max(20),
  minNoticeHours: z.number().int().min(0).max(72),
  horizonDays: z.number().int().min(1).max(60),
});

export async function saveRules(patch: Partial<Omit<BookingRules, "slotMinutes">>, asExpertId?: string): Promise<ActionResult> {
  return withAvailability((av) => {
    const next = rulesSchema.safeParse({ ...av.rules, ...patch });
    if (!next.success) return "Those booking rules aren't valid.";
    av.rules = { ...av.rules, ...next.data };
  }, "Booking rules saved", asExpertId);
}

const overrideSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("blocked"), from: z.iso.date(), to: z.iso.date(), note: z.string().max(60).optional() }),
  z.object({ kind: z.literal("extra"), from: z.iso.date(), to: z.iso.date(), start: hhmm, end: hhmm, note: z.string().max(60).optional() }),
]);

export async function addOverride(input: z.input<typeof overrideSchema>, asExpertId?: string): Promise<ActionResult> {
  const p = overrideSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Check the dates and times." };
  const v = p.data;
  if (v.to < v.from) return { ok: false, error: "The end date is before the start date." };
  if (v.kind === "extra" && toMinutes(v.end) - toMinutes(v.start) < 20) return { ok: false, error: "Extra hours need at least 20 minutes." };
  const o: DateOverride =
    v.kind === "blocked"
      ? { id: newId("ov"), kind: "blocked", from: v.from, to: v.to, ...(v.note ? { note: v.note } : {}) }
      : { id: newId("ov"), kind: "extra", from: v.from, to: v.to, windows: [{ start: v.start, end: v.end }], ...(v.note ? { note: v.note } : {}) };
  return withAvailability((av) => {
    av.overrides.push(o);
    av.overrides.sort((a, b) => a.from.localeCompare(b.from));
  }, o.kind === "blocked" ? "Days blocked" : "Extra hours added", asExpertId);
}

export async function removeOverride(id: string, asExpertId?: string): Promise<ActionResult> {
  return withAvailability((av) => {
    av.overrides = av.overrides.filter((o) => o.id !== id);
  }, "Removed", asExpertId);
}

/* --------------------------- Consultation outcome ------------------------ */

export async function logOutcome(requestId: string, outcome: "completed" | "no_show", notes: string): Promise<ActionResult> {
  const e = await requireActiveExpert();
  await connectDB();
  const r = await RequestModel.findOne({ _id: requestId, expertId: e.id }).lean<{ slotStart: Date; status: string }>();
  if (!r) return { ok: false, error: "Consultation not found." };
  if (r.slotStart.getTime() > Date.now()) return { ok: false, error: "You can log the outcome once the call has started." };
  if (!["confirmed", "completed", "no_show"].includes(r.status)) return { ok: false, error: "Only confirmed consultations can be marked." };
  const set: Record<string, unknown> = { status: outcome, outcomeAt: new Date() };
  if (notes.trim()) set.notes = notes.trim().slice(0, 2000);
  await RequestModel.updateOne({ _id: requestId, expertId: e.id }, { $set: set });
  // The thank-you with the expert's code goes once, the first time it's marked completed.
  if (outcome === "completed" && r.status !== "completed") await onCompleted(requestId);
  return done(outcome === "completed" ? "Marked completed" : "Marked no-show");
}

export async function saveNotes(requestId: string, notes: string): Promise<ActionResult> {
  const e = await requireActiveExpert();
  await connectDB();
  const res = await RequestModel.updateOne({ _id: requestId, expertId: e.id }, { $set: { notes: notes.trim().slice(0, 2000) } });
  if (!res.matchedCount) return { ok: false, error: "Consultation not found." };
  return done("Notes saved");
}

/* ------------------------------ Recommend -------------------------------- */

const recommendSchema = z.object({
  clientName: z.string().trim().min(2, "Enter the customer's name").max(80),
  product: z.string().min(1).max(80),
  note: z.string().trim().max(300).optional(),
  consent: z.literal("on", { error: "Tick that your customer agreed to hear from FUYL" }),
  leadId: z.string().max(40).optional(),
});

export async function sendRecommendation(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const e = await requireActiveExpert();
  if (!(await rateLimitShared(`rec:${e.id}`, 30, 60 * 60_000)).ok) return { ok: false, error: "That's a lot of messages in an hour. Please try again later." };
  const raw = Object.fromEntries(form) as Record<string, string>;
  const p = recommendSchema.safeParse(raw);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the form." };
  const v = p.data;

  await connectDB();
  let phone: string | null;
  if (v.leadId) {
    // A past consultation lead: use the number that visitor booked with.
    const lead = await RequestModel.findOne({ _id: v.leadId, expertId: e.id, status: "completed" }).lean<{ visitor: { phone: string } }>();
    if (!lead) return { ok: false, error: "That consultation isn't available to recommend." };
    phone = lead.visitor.phone;
  } else {
    phone = toE164(raw.phone ?? "");
    if (!phone) return { ok: false, error: "Enter a 10-digit Indian mobile number" };
  }

  const recId = newId("rec");
  await RecommendationModel.create({
    _id: recId,
    expertId: e.id,
    clientName: v.clientName,
    phone,
    product: v.product || PRODUCT,
    note: v.note || undefined,
    sentAt: new Date(),
    status: "sent",
  });
  if (v.leadId) await RequestModel.updateOne({ _id: v.leadId, expertId: e.id }, { $set: { recommendedAt: new Date() } });
  const plan = await PlanModel.findById(e.commissionPlanId, { customerDiscountPercent: 1 }).lean<{ customerDiscountPercent: number }>();
  const sent = await notify(
    "client.recommendation.whatsapp",
    phone,
    {
      clientName: v.clientName.split(" ")[0],
      expertName: e.displayName || e.fullName,
      product: v.product || PRODUCT,
      note: v.note ? `"${v.note}"` : "",
      discount: plan?.customerDiscountPercent ?? 10,
      code: e.code,
      // A tracked link: opening it marks the recommendation Opened, then goes to the store with the code.
      link: new URL(`/go/${recId}`, env().APP_URL).toString(),
    },
    { expertId: e.id },
  );
  await audit({ actor: e.id, action: "recommendation.sent", object: recId, after: { delivery: sent.status } });
  // The recommendation is saved either way; reporting success stops a second, duplicate send.
  if (sent.status === "failed") return done(`Saved. WhatsApp didn't go through just now, so FUYL will retry sending it to ${v.clientName}.`);
  return done(`Sent to ${v.clientName} on WhatsApp`);
}

/* --------------------------- Visitor booking ----------------------------- */

export async function sendOtp(rawPhone: string): Promise<ActionResult> {
  const phone = toE164(rawPhone);
  if (!phone) return { ok: false, error: "Enter a 10-digit Indian mobile number." };
  const { ip } = await requestMeta();
  const r = await issueOtp("booking", phone, ip);
  return r.ok ? { ok: true, message: r.undelivered ? "WhatsApp couldn't deliver the code" : "Code sent on WhatsApp", devCode: r.devCode } : r;
}

const GOALS = ["energy", "gut_health", "weight", "fitness_recovery", "immunity", "skin_hair", "stress_sleep", "general_wellness"] as const;

const bookingSchema = z.object({
  slotStart: z.iso.datetime(),
  name: z.string().trim().min(2, "Enter your name").max(80),
  email: z.email("Enter a valid email"),
  phone: z.string(),
  otp: z.string().regex(/^\d{6}$/, "Enter the 6-digit code we sent"),
  gender: z.enum(["female", "male", "unspecified"]),
  goals: z.array(z.enum(GOALS)).min(1, "Pick at least one goal"),
  language: z.string().min(2).max(30),
  consent: z.literal(true, { error: "Please tick the consent box" }),
  /** From the report's "Book a Free Consultation" button, sent only while "Share my report" stays ticked. */
  assessmentRef: z.string().regex(REF_RE).optional(),
  /** They unticked "Share my report": don't offer one found by their phone either. */
  assessmentDeclined: z.boolean().optional(),
});

/** Answers the "we found your report" offer on the confirmation screen; only the visitor who booked has it. */
const reportOfferToken = (bookingId: string) => hmac(`report-offer:${bookingId}`);

export async function requestConsultation(input: z.input<typeof bookingSchema>): Promise<ActionResult> {
  const p = bookingSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the form." };
  const v = p.data;
  const phone = toE164(v.phone);
  if (!phone) return { ok: false, error: "Enter a 10-digit Indian mobile number." };
  const { ip } = await requestMeta();
  if (!(await rateLimitShared(`book:${ip}`, 10, 60 * 60_000)).ok) return { ok: false, error: "Too many requests. Please try again later." };

  // Check the slot is still free before spending the OTP.
  await connectDB();
  const slotStart = new Date(v.slotStart);
  const now = new Date();
  const day = istDate(slotStart);
  const near = { $gte: new Date(slotStart.getTime() - 86_400_000), $lte: new Date(slotStart.getTime() + 86_400_000) };
  const nearby = async () => plainAll<ConsultationRequest>(await RequestModel.find({ $or: [{ slotStart: near }, { proposedSlotStart: near }] }).lean());
  const experts = await poolExperts();
  const free = pooledSlots(experts, await nearby(), day, now).some((s) => s.start === slotStart.toISOString());
  if (!free) return { ok: false, error: "Someone just took that slot. Please pick another time." };

  const otp = await verifyOtp("booking", phone, v.otp);
  if (!otp.ok) return otp;

  const id = newId("req");
  const settings = await getSettings();
  await RequestModel.create({
    _id: id,
    visitor: { name: v.name, email: v.email, phone, gender: v.gender, goals: v.goals as Goal[], language: v.language },
    slotStart,
    mode: "video",
    status: "requested",
    createdAt: now,
    holdUntil: new Date(now.getTime() + settings.holdHours * 3_600_000),
  });
  // Two visitors can pass the check above at the same moment. Count again now both are saved:
  // the earliest requests keep the places that exist, a later one over capacity is withdrawn.
  const all = await nearby();
  const iso = slotStart.toISOString();
  const isHeldHere = (r: ConsultationRequest) => !r.expertId && occupies(r) && r.slotStart === iso;
  const places = pooledSlots(experts, all.filter((r) => !isHeldHere(r)), day, now).find((s) => s.start === iso)?.capacity ?? 0;
  const queue = all.filter(isHeldHere).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  if (queue.findIndex((r) => r.id === id) >= places) {
    await RequestModel.deleteOne({ _id: id });
    return { ok: false, error: "Someone just took that slot. Please pick another time." };
  }
  await audit({ actor: "visitor", action: "consultation.requested", object: id, ip });
  const report = await attachReport(id, slotStart, phone, v.assessmentRef, v.assessmentDeclined);
  await onRequestCreated(id);
  done("Request received");
  return { ok: true, message: "Request received", id, ...(report ? { report } : {}) };
}

/**
 * The wellness report for a new booking. With a hand-off (the report's button) and "Share my report" ticked, it is
 * attached now. Otherwise the phone they just verified is looked up, and a report found there is only offered: it is
 * attached if they say yes on the confirmation screen (shareFoundReport). The booking never waits on, or fails for, this.
 */
async function attachReport(id: string, slotStart: Date, phone: string, ref: string | undefined, declined: boolean | undefined): Promise<BookingReport | null> {
  try {
    if (ref) {
      const s = await shareWithBooking(ref, id, slotStart);
      if (s) {
        await RequestModel.updateOne({ _id: id }, { $set: { assessment: { sharedAt: new Date(), takenAt: new Date(s.takenAt), wellness: s.wellness, via: "link" } } });
        await audit({ actor: "visitor", action: "consultation.report_shared", object: id, after: { via: "link" } });
        return { shared: true, takenAt: s.takenAt, wellness: s.wellness };
      }
    }
    if (declined) return null;
    const m = await matchByPhone(phone);
    if (!m) return null;
    await RequestModel.updateOne({ _id: id }, { $set: { assessmentOffer: { ref: m.ref, takenAt: new Date(m.takenAt), wellness: m.wellness } } });
    return { shared: false, takenAt: m.takenAt, wellness: m.wellness, offerToken: reportOfferToken(id) };
  } catch (err) {
    console.warn("[booking] report link failed:", err instanceof Error ? err.message : err);
    return null;
  }
}

/** "Share it with your expert?" on the confirmation screen, for a report found by the visitor's phone. */
export async function shareFoundReport(bookingId: string, token: string): Promise<ActionResult> {
  if (typeof bookingId !== "string" || typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token) || !safeEqualHex(token, reportOfferToken(bookingId))) {
    return { ok: false, error: "This link isn't valid." };
  }
  const { ip } = await requestMeta();
  if (!(await rateLimitShared(`report-offer:${ip}`, 20, 60 * 60_000)).ok) return { ok: false, error: "Too many tries. Please try again later." };
  await connectDB();
  const r = await RequestModel.findById(bookingId, { assessmentOffer: 1, assessment: 1, slotStart: 1, status: 1 }).lean<{
    assessmentOffer?: { ref?: string };
    assessment?: { sharedAt?: Date };
    slotStart: Date;
    status: string;
  }>();
  if (!r) return { ok: false, error: "This link isn't valid." };
  if (r.assessment?.sharedAt) return { ok: true, message: "Your report is already shared with your expert." };
  if (!r.assessmentOffer?.ref || r.status === "cancelled") return { ok: false, error: "This report can't be shared any more." };
  const s = await shareWithBooking(r.assessmentOffer.ref, bookingId, new Date(r.slotStart));
  if (!s) return { ok: false, error: "We couldn't share your report just now. Please try again." };
  await RequestModel.updateOne(
    { _id: bookingId },
    { $set: { assessment: { sharedAt: new Date(), takenAt: new Date(s.takenAt), wellness: s.wellness, via: "phone" } }, $unset: { assessmentOffer: 1 } },
  );
  await audit({ actor: "visitor", action: "consultation.report_shared", object: bookingId, after: { via: "phone" }, ip });
  return { ok: true, message: "Shared. Your expert will see your report before the call." };
}
