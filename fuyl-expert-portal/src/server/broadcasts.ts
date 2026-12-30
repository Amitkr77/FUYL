import "server-only";
import { cleanParam, cleanPhone, MAX_RECIPIENTS, paramCount, type BulkTemplate } from "@/lib/broadcast";
import { newId } from "./crypto";
import { connectDB } from "./db";
import { env, showCodes } from "./env";
import { BroadcastModel, BroadcastRecipientModel, WhatsAppOptOutModel } from "./models";

/**
 * Bulk WhatsApp: one approved Meta template sent to an uploaded list. Each
 * person is a row in broadcast_recipients; rows are sent in small batches
 * (by the admin screen while it's open, and by the scheduled job), and Meta's
 * delivery webhook fills in delivered and read.
 */

type MetaComponent = { type: string; format?: string; text?: string; buttons?: { type: string; text: string; url?: string }[] };
type MetaTemplate = { name: string; language: string; category: string; status: string; components?: MetaComponent[] };

/** Approved templates that can go to a list: blanks in the body only, no media header, no blanks in a button link. */
export async function bulkTemplates(): Promise<{ templates: BulkTemplate[]; error?: string }> {
  const e = env();
  if (!e.WHATSAPP_TOKEN || !e.WHATSAPP_BUSINESS_ACCOUNT_ID) return { templates: [], error: "WhatsApp isn't connected: WHATSAPP_TOKEN and WHATSAPP_BUSINESS_ACCOUNT_ID are needed." };
  try {
    const res = await fetch(
      `https://graph.facebook.com/${e.WHATSAPP_API_VERSION}/${e.WHATSAPP_BUSINESS_ACCOUNT_ID}/message_templates?fields=name,status,category,language,components&limit=200`,
      { headers: { Authorization: `Bearer ${e.WHATSAPP_TOKEN}` }, cache: "no-store", signal: AbortSignal.timeout(10_000) },
    );
    const body = (await res.json().catch(() => ({}))) as { data?: MetaTemplate[]; error?: { message?: string } };
    if (!res.ok) return { templates: [], error: body.error?.message ?? `WhatsApp API ${res.status}` };
    const templates = (body.data ?? [])
      .filter((t) => t.status === "APPROVED" && t.category !== "AUTHENTICATION")
      .flatMap((t): BulkTemplate[] => {
        const parts = t.components ?? [];
        const header = parts.find((c) => c.type === "HEADER");
        const bodyText = parts.find((c) => c.type === "BODY")?.text ?? "";
        const buttons = parts.find((c) => c.type === "BUTTONS")?.buttons ?? [];
        if (header && (header.format !== "TEXT" || /\{\{/.test(header.text ?? ""))) return [];
        if (buttons.some((b) => /\{\{/.test(b.url ?? ""))) return [];
        return [{
          name: t.name,
          language: t.language,
          category: t.category,
          body: [header?.text, bodyText].filter(Boolean).join("\n\n"),
          footer: parts.find((c) => c.type === "FOOTER")?.text,
          buttons: buttons.map((b) => b.text),
          params: paramCount(bodyText),
        }];
      })
      .sort((a, b) => (a.category === b.category ? a.name.localeCompare(b.name) : a.category === "MARKETING" ? -1 : 1));
    return { templates };
  } catch (err) {
    return { templates: [], error: err instanceof Error ? err.message : "Couldn't reach WhatsApp" };
  }
}

export type SendOutcome = { status: "sent"; providerId?: string } | { status: "logged" } | { status: "failed"; error: string };

/** Sends one template message with body blanks. */
export async function sendTemplate(to: string, t: { name: string; language: string }, vars: string[]): Promise<SendOutcome> {
  const e = env();
  if (e.WHATSAPP_PROVIDER === "log") {
    if (!showCodes()) return { status: "failed", error: "WhatsApp is not set up (WHATSAPP_PROVIDER=log)" };
    console.info(`[whatsapp bulk] ${to} · ${t.name}: ${vars.join(" | ")}`);
    return { status: "logged" };
  }
  if (!e.WHATSAPP_TOKEN || !e.WHATSAPP_PHONE_NUMBER_ID) return { status: "failed", error: "WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID are required" };
  const components = vars.length ? [{ type: "body", parameters: vars.map((text) => ({ type: "text", text })) }] : [];
  try {
    const res = await fetch(`https://graph.facebook.com/${e.WHATSAPP_API_VERSION}/${e.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${e.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to: to.replace(/^\+/, ""), type: "template", template: { name: t.name, language: { code: t.language }, components } }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string; error_data?: { details?: string } } };
    if (!res.ok) return { status: "failed", error: body.error?.error_data?.details ?? body.error?.message ?? `WhatsApp API ${res.status}` };
    return { status: "sent", providerId: body.messages?.[0]?.id };
  } catch (err) {
    return { status: "failed", error: err instanceof Error ? err.message : "WhatsApp request failed" };
  }
}

export interface NewBroadcast {
  name: string;
  template: BulkTemplate;
  rows: { phone: string; name?: string; vars: string[] }[];
  admin: { id: string; name: string };
  /** Rows the CSV screen already left out before sending. */
  leftOut?: { invalid: number; duplicate: number };
}

/** Saves the list as one bulk send, leaving out opted-out, invalid and repeated numbers. */
export async function createBroadcast(input: NewBroadcast): Promise<{ id: string; total: number; skipped: { optedOut: number; invalid: number; duplicate: number } }> {
  await connectDB();
  const seen = new Set<string>();
  let invalid = 0;
  let duplicate = 0;
  const clean: { phone: string; name: string; vars: string[] }[] = [];
  for (const r of input.rows) {
    const phone = cleanPhone(r.phone);
    const vars = r.vars.slice(0, input.template.params).map(cleanParam);
    if (!phone || vars.length < input.template.params || vars.some((v) => !v)) {
      invalid++;
      continue;
    }
    if (seen.has(phone)) {
      duplicate++;
      continue;
    }
    seen.add(phone);
    clean.push({ phone, name: (r.name ?? "").slice(0, 120), vars });
  }
  const opted = new Set((await WhatsAppOptOutModel.find({ _id: { $in: [...seen] } }).select("_id").lean()).map((o) => o._id));
  const send = clean.filter((r) => !opted.has(r.phone)).slice(0, MAX_RECIPIENTS);
  const id = newId("bc");
  const prior = (n: unknown) => (Number.isInteger(n) && (n as number) > 0 ? Math.min(n as number, 1_000_000) : 0);
  const skipped = { optedOut: opted.size, invalid: invalid + prior(input.leftOut?.invalid), duplicate: duplicate + prior(input.leftOut?.duplicate) };
  await BroadcastModel.create({
    _id: id,
    name: input.name.slice(0, 120),
    templateName: input.template.name,
    language: input.template.language,
    category: input.template.category,
    body: input.template.body,
    total: send.length,
    skipped,
    status: send.length ? "sending" : "done",
    createdBy: input.admin.id,
    createdByName: input.admin.name,
    createdAt: new Date(),
    finishedAt: send.length ? undefined : new Date(),
  });
  for (let i = 0; i < send.length; i += 1000) {
    await BroadcastRecipientModel.insertMany(send.slice(i, i + 1000).map((r) => ({ _id: newId("bcr"), broadcastId: id, ...r, status: "queued" })), { ordered: false });
  }
  return { id, total: send.length, skipped };
}

/** Sends the next batch of a bulk send. Returns how many are still waiting. */
export async function sendBatch(broadcastId: string, limit = 60): Promise<{ sent: number; failed: number; remaining: number }> {
  await connectDB();
  const b = await BroadcastModel.findById(broadcastId).lean<{ _id: string; templateName: string; language: string; status: string }>();
  if (!b || b.status !== "sending") return { sent: 0, failed: 0, remaining: 0 };
  // A batch cut off mid-way (a timeout, a deploy) can't tell whether WhatsApp got those messages: record them as failed, never send twice.
  await BroadcastRecipientModel.updateMany(
    { broadcastId, status: "sending", claimedAt: { $lt: new Date(Date.now() - 10 * 60_000) } },
    { $set: { status: "failed", error: "Interrupted while sending; it may or may not have been delivered" } },
  );
  const rows: { _id: string; phone: string; vars: string[] }[] = [];
  for (let i = 0; i < limit; i++) {
    const r = await BroadcastRecipientModel.findOneAndUpdate({ broadcastId, status: "queued" }, { $set: { status: "sending", claimedAt: new Date() } }, { new: true }).lean<{ _id: string; phone: string; vars: string[] }>();
    if (!r) break;
    rows.push(r);
  }
  let sent = 0;
  let failed = 0;
  for (let i = 0; i < rows.length; i += 10) {
    await Promise.all(
      rows.slice(i, i + 10).map(async (r) => {
        const out = await sendTemplate(r.phone, { name: b.templateName, language: b.language }, r.vars ?? []);
        if (out.status === "failed") failed++;
        else sent++;
        await BroadcastRecipientModel.updateOne(
          { _id: r._id },
          out.status === "failed"
            ? { $set: { status: "failed", error: out.error.slice(0, 300) } }
            : { $set: { status: out.status, sentAt: new Date(), providerId: out.status === "sent" ? out.providerId : undefined } },
        );
      }),
    );
  }
  const remaining = await BroadcastRecipientModel.countDocuments({ broadcastId, status: { $in: ["queued", "sending"] } });
  if (!remaining) await BroadcastModel.updateOne({ _id: broadcastId, status: "sending" }, { $set: { status: "done", finishedAt: new Date() } });
  return { sent, failed, remaining };
}

/** Stops a bulk send: whoever hasn't been sent to yet is left out. */
export async function cancelBroadcast(broadcastId: string): Promise<number> {
  await connectDB();
  const r = await BroadcastRecipientModel.updateMany({ broadcastId, status: "queued" }, { $set: { status: "cancelled" } });
  await BroadcastModel.updateOne({ _id: broadcastId, status: "sending" }, { $set: { status: "cancelled", finishedAt: new Date() } });
  return r.modifiedCount;
}

/** For the scheduled job: carry on with bulk sends nobody is watching. */
export async function sendQueuedBroadcasts(limit = 300): Promise<number> {
  await connectDB();
  const open = await BroadcastModel.find({ status: "sending" }).sort({ createdAt: 1 }).select("_id").lean<{ _id: string }[]>();
  let n = 0;
  for (const b of open) {
    while (n < limit) {
      const r = await sendBatch(b._id, Math.min(60, limit - n));
      n += r.sent + r.failed;
      if (!r.remaining || r.sent + r.failed === 0) break;
    }
    if (n >= limit) break;
  }
  return n;
}

/** Delivery updates from Meta's webhook for bulk messages. */
export async function applyBroadcastStatus(providerId: string, status: string, when: Date, error?: string): Promise<boolean> {
  if (status === "delivered") {
    const r = await BroadcastRecipientModel.updateOne({ providerId, delivery: { $ne: "read" } }, { $set: { delivery: "delivered", deliveredAt: when } });
    return r.matchedCount > 0 || (await BroadcastRecipientModel.exists({ providerId })) !== null;
  }
  if (status === "read") return (await BroadcastRecipientModel.updateOne({ providerId }, { $set: { delivery: "read", readAt: when } })).matchedCount > 0;
  if (status === "failed") return (await BroadcastRecipientModel.updateOne({ providerId }, { $set: { status: "failed", error: (error ?? "WhatsApp couldn't deliver it").slice(0, 300) } })).matchedCount > 0;
  return false;
}

const STOP_WORDS = /^\s*(stop|unsubscribe|stop all|stop promotions)\s*[.!]*\s*$/i;

/** A reply of STOP keeps that number out of every future bulk send. */
export async function recordOptOut(from: string, text: string): Promise<boolean> {
  if (!STOP_WORDS.test(text)) return false;
  await WhatsAppOptOutModel.updateOne({ _id: from }, { $setOnInsert: { at: new Date(), text: text.slice(0, 40) } }, { upsert: true });
  return true;
}

/* --------------------------------- Reading -------------------------------- */

export interface BroadcastCounts {
  queued: number;
  sent: number;
  delivered: number;
  read: number;
  failed: number;
  cancelled: number;
}
export interface BroadcastRow {
  id: string;
  name: string;
  templateName: string;
  body: string;
  total: number;
  skipped: { optedOut: number; invalid: number; duplicate: number };
  status: "sending" | "done" | "cancelled";
  createdByName?: string;
  createdAt: string;
  finishedAt?: string;
  counts: BroadcastCounts;
}

async function countsFor(ids: string[]): Promise<Map<string, BroadcastCounts>> {
  const rows = await BroadcastRecipientModel.aggregate<{ _id: { b: string; s: string; d?: string }; n: number }>([
    { $match: { broadcastId: { $in: ids } } },
    { $group: { _id: { b: "$broadcastId", s: "$status", d: "$delivery" }, n: { $sum: 1 } } },
  ]);
  const out = new Map<string, BroadcastCounts>();
  for (const id of ids) out.set(id, { queued: 0, sent: 0, delivered: 0, read: 0, failed: 0, cancelled: 0 });
  for (const r of rows) {
    const c = out.get(r._id.b)!;
    if (r._id.s === "queued" || r._id.s === "sending") c.queued += r.n;
    else if (r._id.s === "failed") c.failed += r.n;
    else if (r._id.s === "cancelled") c.cancelled += r.n;
    else {
      c.sent += r.n;
      if (r._id.d === "delivered") c.delivered += r.n;
      if (r._id.d === "read") {
        c.delivered += r.n;
        c.read += r.n;
      }
    }
  }
  return out;
}

const toRow = (b: Record<string, unknown>, counts: BroadcastCounts): BroadcastRow => ({
  id: String(b._id),
  name: String(b.name ?? ""),
  templateName: String(b.templateName ?? ""),
  body: String(b.body ?? ""),
  total: Number(b.total ?? 0),
  skipped: (b.skipped as BroadcastRow["skipped"]) ?? { optedOut: 0, invalid: 0, duplicate: 0 },
  status: (b.status as BroadcastRow["status"]) ?? "done",
  createdByName: b.createdByName as string | undefined,
  createdAt: new Date(b.createdAt as Date).toISOString(),
  finishedAt: b.finishedAt ? new Date(b.finishedAt as Date).toISOString() : undefined,
  counts,
});

export async function listBroadcasts(): Promise<{ rows: BroadcastRow[]; optOuts: number }> {
  await connectDB();
  const docs = await BroadcastModel.find().sort({ createdAt: -1 }).limit(100).lean<Record<string, unknown>[]>();
  const counts = await countsFor(docs.map((d) => String(d._id)));
  return { rows: docs.map((d) => toRow(d, counts.get(String(d._id))!)), optOuts: await WhatsAppOptOutModel.countDocuments() };
}

export interface RecipientRow {
  id: string;
  phone: string;
  name: string;
  vars: string[];
  status: string;
  delivery?: string;
  error?: string;
  sentAt?: string;
}

export async function broadcastDetail(id: string, filter?: string): Promise<{ broadcast: BroadcastRow; recipients: RecipientRow[]; shown: number } | null> {
  await connectDB();
  const b = await BroadcastModel.findById(id).lean<Record<string, unknown>>();
  if (!b) return null;
  const counts = (await countsFor([id])).get(id)!;
  const q: Record<string, unknown> = { broadcastId: id };
  if (filter === "failed") q.status = "failed";
  else if (filter === "read") q.delivery = "read";
  else if (filter === "waiting") q.status = { $in: ["queued", "sending"] };
  const docs = await BroadcastRecipientModel.find(q).sort({ _id: 1 }).limit(500).lean<Record<string, unknown>[]>();
  return {
    broadcast: toRow(b, counts),
    shown: await BroadcastRecipientModel.countDocuments(q),
    recipients: docs.map((r) => ({
      id: String(r._id),
      phone: String(r.phone ?? ""),
      name: String(r.name ?? ""),
      vars: (r.vars as string[]) ?? [],
      status: String(r.status ?? ""),
      delivery: r.delivery as string | undefined,
      error: r.error as string | undefined,
      sentAt: r.sentAt ? new Date(r.sentAt as Date).toISOString() : undefined,
    })),
  };
}

/** Failed rows as CSV, to fix and send again. */
export async function failedCsv(id: string): Promise<string> {
  await connectDB();
  const docs = await BroadcastRecipientModel.find({ broadcastId: id, status: "failed" }).sort({ _id: 1 }).lean<Record<string, unknown>[]>();
  // Quoted, and never read as a formula by Excel; numbers without "+" (91… for India, 00… otherwise) so they upload again as they are.
  const q = (v: unknown) => {
    let x = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(x)) x = `'${x}`;
    return `"${x.replace(/"/g, '""')}"`;
  };
  const num = (p: unknown) => (String(p ?? "").startsWith("+91") ? String(p).slice(1) : `00${String(p ?? "").replace(/^\+/, "")}`);
  const width = Math.max(0, ...docs.map((d) => ((d.vars as string[]) ?? []).length));
  const head = ["name", "phone", ...Array.from({ length: width }, (_, i) => `blank_${i + 1}`), "error"];
  return [head.join(","), ...docs.map((d) => [d.name, num(d.phone), ...Array.from({ length: width }, (_, i) => ((d.vars as string[]) ?? [])[i]), d.error].map(q).join(","))].join("\n");
}
