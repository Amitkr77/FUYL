import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Types } from "mongoose";
import { connectDB } from "@/lib/db";
import { env } from "@/lib/env";
import { randomToken, sha256 } from "@/lib/crypto";
import { Contact, ConsultShare, StdAssessment, StdReport } from "@/models/std";
import { CURRENT_SUPPLEMENTS, DIETS } from "@/std/questions";
import type { Report } from "@/std/report";

/**
 * Sharing a report with a free consultation in the expert portal.
 *
 * 1. "Book a Free Consultation" creates a pending hand-off and sends the
 *    person to the booking page with its reference (?ar=…). The reference is
 *    useless without PARTNER_API_SECRET, which only the two servers hold, and
 *    it is never the report's own link.
 * 2. The portal reads it (server to server) to prefill the form, and attaches
 *    its booking once the person books with "share my report" ticked.
 * 3. The assigned expert sees a summary, and can open the full report through
 *    a signed link that lasts a few minutes. Every opening is logged.
 *
 * Access ends SHARE_DAYS after the call (TTL), when the person asks for their
 * data to be deleted, or when it is deleted.
 */

const DAY = 86_400_000;
/** An unused hand-off (button clicked, nothing booked) lapses after this. */
const HANDOFF_DAYS = 3;
/** How long after the call the expert can still see the report. */
export const SHARE_DAYS = 14;
/** The phone match only offers reports this recent. */
const PHONE_MATCH_DAYS = 180;
/** The signed full-report link lasts this long. */
const LINK_MINUTES = 10;

export const REF_RE = /^[A-Za-z0-9_-]{32,64}$/;
export const BOOKING_RE = /^[A-Za-z0-9_-]{4,64}$/;

let warned = false;

/** The shared secret, or null when linking is off. A value under 32 characters is ignored (logged once), not fatal. */
export function partnerSecret(): string | null {
  const s = env().PARTNER_API_SECRET;
  if (!s) return null;
  if (s.length < 32) {
    if (!warned) console.warn(`[partner] PARTNER_API_SECRET is ${s.length} characters; it needs at least 32 (the same value as the expert portal). Bookings aren't linked until it's fixed.`);
    warned = true;
    return null;
  }
  return s;
}

/** Constant-time check of the portal's `Authorization: Bearer <secret>`. */
export function partnerAuthorised(req: Request): boolean {
  const secret = partnerSecret();
  if (!secret) return false;
  const got = Buffer.from((req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, ""));
  const want = Buffer.from(secret);
  return got.length === want.length && timingSafeEqual(got, want);
}

const sign = (secret: string, id: string, exp: number) => createHmac("sha256", secret).update(`report-link.${id}.${exp}`).digest("base64url");

export function verifyReportLink(id: string, exp: number, sig: string, now = Date.now()): boolean {
  const secret = partnerSecret();
  if (!secret || !Number.isFinite(exp) || exp < now) return false;
  const a = Buffer.from(sign(secret, id, exp));
  const b = Buffer.from(sig);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** A new pending hand-off for this report; returns the reference for the booking link, or null when linking is off. */
export async function createHandoff(reportId: Types.ObjectId, contactId: Types.ObjectId, via: string, now = new Date()): Promise<string | null> {
  if (!partnerSecret()) return null;
  const ref = randomToken(24);
  await ConsultShare.create({ refHash: sha256(ref), reportId, contactId, via, expiresAt: new Date(now.getTime() + HANDOFF_DAYS * DAY) });
  return ref;
}

/** The report behind a share, unless it's gone, unfinished, or its owner asked for deletion. */
async function liveReport(share: { reportId: Types.ObjectId; contactId: Types.ObjectId }) {
  const [report, contact] = await Promise.all([
    StdReport.findOne({ _id: share.reportId, status: "ready" }, { report: 1, assessmentId: 1, createdAt: 1 }).lean(),
    Contact.findById(share.contactId, { name: 1, phone: 1, email: 1, deletion: 1 }).lean(),
  ]);
  if (!report?.report || !contact || contact.deletion?.requestedAt) return null;
  return { report, contact, data: report.report as Report };
}

const nationalPhone = (e164: string) => (e164.startsWith("+91") ? e164.slice(3) : e164.replace(/^\+/, ""));

export interface Handoff {
  name: string;
  email: string;
  /** 10-digit Indian number, as the booking form takes it. */
  phone: string;
  takenAt: string;
  wellness: number;
  band: string;
}

/** Prefill for the booking form. Only for a hand-off that hasn't been used for a booking yet. */
export async function readHandoff(ref: string, now = new Date()): Promise<Handoff | null> {
  if (!REF_RE.test(ref)) return null;
  await connectDB();
  const share = await ConsultShare.findOne({ refHash: sha256(ref), bookingId: { $exists: false }, expiresAt: { $gt: now } }).lean();
  if (!share) return null;
  const live = await liveReport(share);
  if (!live) return null;
  return {
    name: live.contact.name,
    email: live.contact.email,
    phone: nationalPhone(live.contact.phone),
    takenAt: new Date(live.report.createdAt as Date).toISOString(),
    wellness: live.data.s1.wellness,
    band: live.data.s1.band,
  };
}

/**
 * The booking matched a report by its verified phone: a pending hand-off for
 * the most recent one, which the person can then choose to share.
 */
export async function matchByPhone(e164: string, now = new Date()): Promise<(Pick<Handoff, "takenAt" | "wellness" | "band"> & { ref: string }) | null> {
  if (!partnerSecret() || !/^\+\d{10,15}$/.test(e164)) return null;
  await connectDB();
  const contacts = await Contact.find({ phone: e164, "deletion.requestedAt": { $exists: false } }, { _id: 1 }).lean();
  if (!contacts.length) return null;
  const report = await StdReport.findOne(
    { contactId: { $in: contacts.map((c) => c._id) }, status: "ready", createdAt: { $gt: new Date(now.getTime() - PHONE_MATCH_DAYS * DAY) } },
    { contactId: 1, report: 1, createdAt: 1 },
  )
    .sort({ createdAt: -1 })
    .lean();
  if (!report?.report) return null;
  const ref = await createHandoff(report._id, report.contactId, "phone", now);
  if (!ref) return null;
  const data = report.report as Report;
  return { ref, takenAt: new Date(report.createdAt as Date).toISOString(), wellness: data.s1.wellness, band: data.s1.band };
}

export type ShareResult = { ok: true; takenAt: string; wellness: number } | { ok: false; status: number; error: string };

/** The person booked and agreed: attach the booking. Access lasts until SHARE_DAYS after the call. */
export async function attachBooking(ref: string, bookingId: string, slotStart: Date, now = new Date()): Promise<ShareResult> {
  if (!REF_RE.test(ref) || !BOOKING_RE.test(bookingId) || Number.isNaN(slotStart.getTime())) return { ok: false, status: 400, error: "Invalid request." };
  await connectDB();
  const share = await ConsultShare.findOne({ refHash: sha256(ref), expiresAt: { $gt: now } });
  if (!share) return { ok: false, status: 404, error: "Unknown or expired reference." };
  if (share.bookingId && share.bookingId !== bookingId) return { ok: false, status: 409, error: "Already shared with another booking." };
  const live = await liveReport(share);
  if (!live) return { ok: false, status: 410, error: "The report is no longer available." };
  // One booking shows one report: a newer share replaces an older one.
  await ConsultShare.deleteMany({ bookingId, _id: { $ne: share._id } });
  share.bookingId = bookingId;
  share.slotStart = slotStart;
  share.sharedAt = share.sharedAt ?? now;
  share.expiresAt = new Date(Math.max(slotStart.getTime(), now.getTime()) + SHARE_DAYS * DAY);
  await share.save();
  return { ok: true, takenAt: new Date(live.report.createdAt as Date).toISOString(), wellness: live.data.s1.wellness };
}

const label = (id: string | undefined | null) => (id ? id[0].toUpperCase() + id.slice(1).replace(/[-_]/g, " ") : undefined);

export interface ShareSummary {
  firstName: string;
  takenAt: string;
  sharedAt?: string;
  wellness: number;
  band: string;
  bmi: { value: number; band: string } | null;
  profile: { ageBand?: string; gender?: string; diet?: string };
  pillars: { name: string; score: number; band: string }[];
  /** Focus areas with the concerns and the habits the report already suggested. */
  focus: { name: string; concerns: { name: string; why: string; food: string[]; lifestyle: string[]; doctorNote?: string }[] }[];
  safety: { pregnancy: "pregnant" | "breastfeeding" | null; conditions: string[] };
  currentSupplements: string[];
  somethingElse?: string;
}

export type SummaryResult = { ok: true; summary: ShareSummary } | { ok: false; status: number; reason: "not_shared" | "withdrawn" };

/** What the assigned expert sees on the booking. */
export async function summaryForBooking(bookingId: string, now = new Date()): Promise<SummaryResult> {
  if (!BOOKING_RE.test(bookingId)) return { ok: false, status: 400, reason: "not_shared" };
  await connectDB();
  const share = await ConsultShare.findOne({ bookingId, expiresAt: { $gt: now } }).lean();
  if (!share) return { ok: false, status: 404, reason: "not_shared" };
  const live = await liveReport(share);
  if (!live) return { ok: false, status: 410, reason: "withdrawn" };
  const a = await StdAssessment.findById(live.report.assessmentId, { answers: 1, safety: 1, currentSupplements: 1, somethingElse: 1, ageBand: 1, gender: 1, diet: 1 }).lean();
  const r = live.data;
  const s2 = (a?.answers as { S2?: string } | undefined)?.S2;
  return {
    ok: true,
    summary: {
      firstName: r.firstName,
      takenAt: new Date(live.report.createdAt as Date).toISOString(),
      ...(share.sharedAt ? { sharedAt: new Date(share.sharedAt).toISOString() } : {}),
      wellness: r.s1.wellness,
      band: r.s1.band,
      bmi: r.s1.bmi,
      profile: {
        ...(a?.ageBand ? { ageBand: a.ageBand } : {}),
        ...(a?.gender ? { gender: label(a.gender) } : {}),
        ...(a?.diet ? { diet: DIETS.find((d) => d.id === a.diet)?.label ?? label(a.diet) } : {}),
      },
      pillars: r.s2.pillars.map((p) => ({ name: p.name, score: p.score, band: p.band })),
      focus: r.s3.areas.map((area) => ({
        name: area.name,
        concerns: area.concerns.map((c) => ({ name: c.name, why: c.why, food: c.food, lifestyle: c.lifestyle, ...(c.doctorNote ? { doctorNote: c.doctorNote } : {}) })),
      })),
      safety: { pregnancy: s2 === "pregnant" || s2 === "breastfeeding" ? s2 : null, conditions: a?.safety?.conditions ?? [] },
      currentSupplements: (a?.currentSupplements ?? []).map((id) => CURRENT_SUPPLEMENTS.find((s) => s.id === id)?.label ?? id),
      ...(a?.somethingElse ? { somethingElse: a.somethingElse } : {}),
    },
  };
}

/** A signed link to the full report (PDF) for the expert, valid for LINK_MINUTES. The opening is logged. */
export async function reportLinkForBooking(bookingId: string, viewer: string, now = new Date()): Promise<{ ok: true; url: string; expiresAt: string } | { ok: false; status: number }> {
  const secret = partnerSecret();
  if (!secret || !BOOKING_RE.test(bookingId)) return { ok: false, status: 400 };
  await connectDB();
  const share = await ConsultShare.findOne({ bookingId, expiresAt: { $gt: now } }, { _id: 1, reportId: 1, contactId: 1 }).lean();
  if (!share || !(await liveReport(share))) return { ok: false, status: 404 };
  await ConsultShare.updateOne({ _id: share._id }, { $push: { views: { $each: [{ at: now, by: viewer.slice(0, 120) }], $slice: -200 } } });
  const id = String(share._id);
  const exp = now.getTime() + LINK_MINUTES * 60_000;
  const url = new URL(`/partner/report/${id}`, env().APP_URL);
  url.searchParams.set("e", String(exp));
  url.searchParams.set("s", sign(secret, id, exp));
  return { ok: true, url: url.toString(), expiresAt: new Date(exp).toISOString() };
}

/** The share behind a signed full-report link, if it's still live. */
export async function shareForLink(id: string, now = new Date()) {
  if (!/^[a-f0-9]{24}$/.test(id)) return null;
  await connectDB();
  const share = await ConsultShare.findOne({ _id: id, bookingId: { $exists: true }, expiresAt: { $gt: now } }).lean();
  if (!share) return null;
  const live = await liveReport(share);
  return live ? { share, report: live.data } : null;
}
