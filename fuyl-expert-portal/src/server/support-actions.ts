"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { SupportEntry, SupportRequest, SupportStatus } from "@/lib/domain/types";
import { toE164 } from "@/lib/phone";
import { EXPERT_QUERY_TOPICS, isUrgent, SUPPORT_CATEGORIES, SUPPORT_STATUS_LABEL, supportRef } from "@/lib/support";
import type { ActionResult } from "./actions";
import { adminFor } from "./admin-session";
import { audit } from "./audit";
import { adminRecipients } from "./consultations";
import { newId } from "./crypto";
import { connectDB } from "./db";
import { notify } from "./messaging";
import { ExpertModel, SupportModel } from "./models";
import { rateLimitShared, requestMeta } from "./rate-limit";
import { plain } from "./serialize";
import { requireExpert } from "./session";
import { getSettings } from "./settings";
import { bookingContext, supportVars } from "./support";

const fail = (error: string): ActionResult => ({ ok: false, error });

/* ------------------------------ Customer form ----------------------------- */

const helpSchema = z.object({
  category: z.enum(SUPPORT_CATEGORIES.map((c) => c.value) as [SupportRequest["category"], ...SupportRequest["category"][]], { message: "Choose what the problem is about." }),
  message: z.string().trim().min(10, "Tell us a little more (at least 10 characters).").max(2000, "Keep the message under 2,000 characters."),
  name: z.string().trim().min(2, "Enter your name.").max(80),
  email: z.email("Enter a valid email so we can reply.").max(120),
  phone: z.string().trim().max(20),
  ref: z.string().trim().max(60),
  /** Hidden field; people never fill it, bots usually do. */
  website: z.string().max(200),
});

export type HelpResult = { ok: true; ref: string; email: string; replyWithin: string } | { ok: false; error: string };

/** A customer asks for help from /help. Public: rate-limited, with a honeypot. */
export async function submitHelpRequest(form: FormData): Promise<HelpResult> {
  const p = helpSchema.safeParse(Object.fromEntries(["category", "message", "name", "email", "phone", "ref", "website"].map((k) => [k, String(form.get(k) ?? "")])));
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the form.") as HelpResult;
  const v = p.data;
  const settings = await getSettings();
  // Bots get a normal-looking answer and nothing is stored.
  if (v.website) return { ok: true, ref: "FUYL-000000", email: v.email, replyWithin: settings.supportReplyWithin };

  const phone = v.phone ? toE164(v.phone) : "";
  if (phone === null) return { ok: false, error: "Enter a 10-digit Indian mobile number, or leave it empty." };
  const { ip } = await requestMeta();
  const email = v.email.toLowerCase();
  if (!(await rateLimitShared(`help:ip:${ip}`, 10, 60 * 60_000)).ok || !(await rateLimitShared(`help:email:${email}`, 5, 60 * 60_000)).ok) {
    return { ok: false, error: `Too many messages. Please wait a while, or write to ${settings.supportEmail}.` };
  }

  await connectDB();
  const booking = await bookingContext(v.ref || undefined);
  const now = new Date();
  const id = newId("sup");
  let ref = supportRef(randomBytes(6));
  for (let i = 0; i < 3 && (await SupportModel.exists({ ref })); i++) ref = supportRef(randomBytes(6));

  const doc = {
    _id: id,
    ref,
    category: v.category,
    message: v.message,
    name: v.name,
    email,
    phone: phone || undefined,
    requestId: booking?.requestId,
    expertId: booking?.expertId,
    slotStart: booking ? new Date(booking.slotStart) : undefined,
    status: "open",
    urgent: isUrgent(v.category, booking?.slotStart, now),
    createdAt: now,
    updatedAt: now,
    ip,
    thread: [],
  };
  await SupportModel.create(doc);
  await audit({ actor: "customer", action: "support.created", object: id, after: { ref, category: v.category, requestId: booking?.requestId }, ip });

  const s = plain<SupportRequest>(doc);
  const vars = supportVars(s, booking?.expertName);
  // The customer's copy; replies go to the support inbox.
  await notify("support.received.email", email, { ...vars, replyWithin: settings.supportReplyWithin }, { requestId: booking?.requestId, replyTo: settings.supportEmail });
  // FUYL's copy; replying from the mailbox reaches the customer.
  await notify("support.new.email", settings.supportEmail, vars, { requestId: booking?.requestId, replyTo: email });
  if (s.urgent) {
    const { phones } = await adminRecipients();
    for (const to of phones) await notify("admin.support_urgent.whatsapp", to, vars, { requestId: booking?.requestId });
  }
  revalidatePath("/admin", "layout");
  return { ok: true, ref, email, replyWithin: settings.supportReplyWithin };
}

/* --------------------------------- Inbox ---------------------------------- */

async function guard() {
  const a = await adminFor("admin");
  if ("error" in a) return { error: a.error } as const;
  await connectDB();
  return a;
}

async function addEntry(id: string, entry: Omit<SupportEntry, "at">, set: Record<string, unknown> = {}) {
  const now = new Date();
  const res = await SupportModel.updateOne({ _id: id }, { $push: { thread: { ...entry, at: now.toISOString() } }, $set: { updatedAt: now, ...set } });
  return res.matchedCount > 0;
}

const done = (message: string): ActionResult => {
  revalidatePath("/admin", "layout");
  return { ok: true, message };
};

export async function setSupportStatus(id: string, status: SupportStatus): Promise<ActionResult> {
  const a = await guard();
  if ("error" in a) return fail(a.error);
  if (!(status in SUPPORT_STATUS_LABEL)) return fail("Unknown status.");
  const set = status === "resolved" ? { status, resolvedAt: new Date() } : { status, resolvedAt: null };
  if (!(await addEntry(id, { by: a.id, byName: a.name, kind: "status", text: `Marked ${SUPPORT_STATUS_LABEL[status].toLowerCase()}` }, set))) return fail("Help request not found.");
  await audit({ actor: a.id, action: "support.status", object: id, after: { status } });
  return done(`Marked ${SUPPORT_STATUS_LABEL[status].toLowerCase()}`);
}

const text = z.string().trim().min(2, "Write something first.").max(4000, "Keep it under 4,000 characters.");

/** An internal note: only FUYL sees it. */
export async function addSupportNote(id: string, note: string): Promise<ActionResult> {
  const a = await guard();
  if ("error" in a) return fail(a.error);
  const p = text.safeParse(note);
  if (!p.success) return fail(p.error.issues[0].message);
  if (!(await addEntry(id, { by: a.id, byName: a.name, kind: "note", text: p.data }))) return fail("Help request not found.");
  await audit({ actor: a.id, action: "support.note", object: id });
  return done("Note added");
}

/** Email the customer, and record it. Opening a reply moves an open request to in progress; `resolve` closes it. */
export async function replySupport(id: string, reply: string, resolve: boolean): Promise<ActionResult> {
  const a = await guard();
  if ("error" in a) return fail(a.error);
  const p = text.safeParse(reply);
  if (!p.success) return fail(p.error.issues[0].message);
  const doc = await SupportModel.findById(id).lean();
  if (!doc) return fail("Help request not found.");
  const s = plain<SupportRequest>(doc);
  const settings = await getSettings();
  const r = await notify("support.reply.email", s.email, { ...supportVars(s), reply: p.data }, { requestId: s.requestId, replyTo: settings.supportEmail });
  if (r.status === "failed") return fail(`The email didn't go out: ${r.error}. Nothing was saved; try again.`);
  const status: SupportStatus = resolve ? "resolved" : s.status === "open" ? "in_progress" : s.status;
  await addEntry(id, { by: a.id, byName: a.name, kind: "reply", text: p.data }, resolve ? { status, resolvedAt: new Date() } : { status });
  await audit({ actor: a.id, action: "support.reply", object: id, after: { status } });
  return done(resolve ? `Reply sent to ${s.email}; marked resolved` : `Reply sent to ${s.email}`);
}

/* ----------------------------- Expert queries ----------------------------- */

const querySchema = z.object({
  topic: z.enum(EXPERT_QUERY_TOPICS, { message: "Choose what it's about." }),
  message: z.string().trim().min(10, "Tell us a little more (at least 10 characters).").max(2000, "Keep the message under 2,000 characters."),
});

/**
 * "Raise a query": approved experts can't edit their details or commercials,
 * so they write to FUYL instead. Lands in the admin Support inbox.
 */
export async function submitExpertQuery(topic: string, message: string): Promise<ActionResult & { ref?: string }> {
  const e = await requireExpert();
  const p = querySchema.safeParse({ topic, message });
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the form.");
  if (!(await rateLimitShared(`query:${e.id}`, 5, 60 * 60_000)).ok) return fail("You've sent several queries in the last hour. We'll reply to those first.");
  await connectDB();
  const settings = await getSettings();
  const now = new Date();
  const id = newId("sup");
  let ref = supportRef(randomBytes(6));
  for (let i = 0; i < 3 && (await SupportModel.exists({ ref })); i++) ref = supportRef(randomBytes(6));
  const doc = {
    _id: id,
    ref,
    category: "expert_query",
    topic: p.data.topic,
    message: p.data.message,
    name: e.fullName,
    email: (e.email ?? "").toLowerCase(),
    phone: e.phone,
    expertId: e.id,
    fromExpert: true,
    status: "open",
    urgent: false,
    createdAt: now,
    updatedAt: now,
    thread: [],
  };
  await SupportModel.create(doc);
  const { ip } = await requestMeta();
  await audit({ actor: e.id, action: "support.expert_query", object: id, after: { ref, topic: p.data.topic }, ip });
  const vars = { ...supportVars(plain<SupportRequest>(doc)), category: `Query from an expert: ${p.data.topic}` };
  if (e.email) await notify("support.received.email", e.email, { ...vars, replyWithin: settings.supportReplyWithin }, { expertId: e.id, replyTo: settings.supportEmail });
  await notify("support.new.email", settings.supportEmail, vars, { expertId: e.id, replyTo: e.email || settings.supportEmail });
  revalidatePath("/admin", "layout");
  return { ok: true, ref, message: `Sent (ref ${ref}). FUYL replies by email within ${settings.supportReplyWithin}.` };
}

/** After a query: let the expert edit their profile and payout details for 48 hours. */
export async function unlockExpertEdits(supportId: string): Promise<ActionResult> {
  const a = await guard();
  if ("error" in a) return fail(a.error);
  const s = await SupportModel.findById(supportId, { expertId: 1, fromExpert: 1 }).lean<{ expertId?: string; fromExpert?: boolean }>();
  if (!s?.fromExpert || !s.expertId) return fail("This isn't a query from an expert.");
  const until = new Date(Date.now() + 48 * 60 * 60_000);
  await ExpertModel.updateOne({ _id: s.expertId }, { $set: { editableUntil: until } });
  await addEntry(supportId, { by: a.id, byName: a.name, kind: "note", text: "Opened the expert's profile and payout details for edits for 48 hours." });
  await audit({ actor: a.id, action: "expert.edits_unlocked", object: s.expertId, after: { until } });
  return done("They can edit their profile and payout details for the next 48 hours. Let them know in your reply.");
}
