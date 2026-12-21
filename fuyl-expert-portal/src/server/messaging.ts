import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import type { Channel, MessageTemplate } from "@/lib/domain/types";
import { orderedParams, render, type Vars } from "@/lib/templates";
import { newId } from "./crypto";
import { connectDB } from "./db";
import { env, showCodes } from "./env";
import { NotificationModel, TemplateModel } from "./models";
import { plain } from "./serialize";
import { defaultTemplate } from "./template-defaults";

/**
 * Outbound WhatsApp and email (spec "Notifications"). Every message is
 * recorded in `notifications` (the spec's notifications table) with its
 * delivery status; failures are retried by the cron job.
 */

export type SendResult = { status: "sent"; providerId?: string } | { status: "logged" } | { status: "failed"; error: string };

export async function templateById(id: string): Promise<MessageTemplate | null> {
  await connectDB();
  const doc = await TemplateModel.findById(id).lean();
  return doc ? plain<MessageTemplate>(doc) : (defaultTemplate(id) ?? null);
}

/* -------------------------------- WhatsApp -------------------------------- */

async function sendWhatsApp(to: string, t: MessageTemplate, vars: Vars): Promise<SendResult> {
  const e = env();
  if (e.WHATSAPP_PROVIDER === "log") {
    if (!showCodes()) return { status: "failed", error: "WhatsApp is not set up (WHATSAPP_PROVIDER=log)" };
    console.info(`[whatsapp] ${to} · ${t.id}: ${render(t.body, vars)}`);
    return { status: "logged" };
  }
  if (!e.WHATSAPP_TOKEN || !e.WHATSAPP_PHONE_NUMBER_ID) return { status: "failed", error: "WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID are required" };
  if (!t.providerName) return { status: "failed", error: `Template ${t.id} has no approved WhatsApp template name` };

  const params = orderedParams(t.params, vars).map((text) => ({ type: "text", text: text.slice(0, 1000) }));
  const components: unknown[] = [{ type: "body", parameters: params }];
  // Authentication templates carry the code again on their copy-code button.
  if (t.id === "otp.whatsapp") components.push({ type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: String(vars.code) }] });

  try {
    const res = await fetch(`https://graph.facebook.com/${e.WHATSAPP_API_VERSION}/${e.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${e.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: to.replace(/^\+/, ""),
        type: "template",
        template: { name: t.providerName, language: { code: t.language ?? "en" }, components },
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string } };
    if (!res.ok) return { status: "failed", error: body.error?.message ?? `WhatsApp API ${res.status}` };
    return { status: "sent", providerId: body.messages?.[0]?.id };
  } catch (err) {
    return { status: "failed", error: err instanceof Error ? err.message : "WhatsApp request failed" };
  }
}

/* --------------------------------- Email ---------------------------------- */

let transport: Transporter | null = null;

async function sendEmail(to: string, t: MessageTemplate, vars: Vars, replyTo?: string): Promise<SendResult> {
  const e = env();
  const subject = render(t.subject ?? "FUYL", vars);
  const text = render(t.body, vars);
  if (!e.EMAIL_SMTP_URL) {
    if (!showCodes()) return { status: "failed", error: "Email is not set up (EMAIL_SMTP_URL)" };
    console.info(`[email] ${to}${replyTo ? ` (reply-to ${replyTo})` : ""} · ${subject}\n${text}`);
    return { status: "logged" };
  }
  try {
    transport ??= nodemailer.createTransport(e.EMAIL_SMTP_URL);
    const info = await transport.sendMail({ from: e.EMAIL_FROM, to, subject, text, replyTo });
    return { status: "sent", providerId: info.messageId };
  } catch (err) {
    return { status: "failed", error: err instanceof Error ? err.message : "Email failed" };
  }
}

/* --------------------------------- Send ----------------------------------- */

export interface NotifyMeta {
  requestId?: string;
  expertId?: string;
  /** Email only: where replies go. Stored so a retried email keeps it. */
  replyTo?: string;
}

async function deliver(channel: Channel, recipient: string, t: MessageTemplate, vars: Vars, replyTo?: string): Promise<SendResult> {
  return channel === "whatsapp" ? sendWhatsApp(recipient, t, vars) : sendEmail(recipient, t, vars, replyTo);
}

/**
 * Send one templated message and record it. Never throws: a failed message
 * is stored as failed and retried later, so it can't break the user's action.
 * The OTP code itself is never stored.
 */
export async function notify(templateId: string, recipient: string | undefined, vars: Vars, { replyTo, ...meta }: NotifyMeta = {}): Promise<SendResult> {
  if (!recipient) return { status: "failed", error: "No recipient" };
  const t = await templateById(templateId);
  if (!t) {
    console.error(`[notify] unknown template ${templateId}`);
    return { status: "failed", error: `Unknown template ${templateId}` };
  }
  const result = await deliver(t.channel, recipient, t, vars, replyTo);
  const secret = templateId === "otp.whatsapp";
  try {
    await NotificationModel.create({
      _id: newId("ntf"),
      templateId,
      channel: t.channel,
      recipient,
      vars: secret ? undefined : vars,
      ...meta,
      replyTo: t.channel === "email" ? replyTo : undefined,
      status: result.status,
      error: result.status === "failed" ? result.error : undefined,
      providerId: result.status === "sent" ? result.providerId : undefined,
      attempts: 1,
      createdAt: new Date(),
      sentAt: result.status === "failed" ? undefined : new Date(),
    });
  } catch (err) {
    console.error("[notify] could not record notification", err instanceof Error ? err.message : err);
  }
  return result;
}

/** Retry failed messages from the last day (called by the cron job). OTPs are not retried; they'd be stale. */
export async function retryFailed(limit = 50): Promise<number> {
  await connectDB();
  const failed = await NotificationModel.find({
    status: "failed",
    attempts: { $lt: 3 },
    templateId: { $ne: "otp.whatsapp" },
    createdAt: { $gte: new Date(Date.now() - 86_400_000) },
  })
    .limit(limit)
    .lean<{ _id: string; templateId: string; recipient: string; vars?: Vars; replyTo?: string }[]>();
  let ok = 0;
  for (const n of failed) {
    const t = await templateById(n.templateId);
    if (!t) continue;
    const r = await deliver(t.channel, n.recipient, t, n.vars ?? {}, n.replyTo);
    await NotificationModel.updateOne(
      { _id: n._id },
      { $inc: { attempts: 1 }, $set: r.status === "failed" ? { error: r.error } : { status: r.status, sentAt: new Date(), error: undefined } },
    );
    if (r.status !== "failed") ok++;
  }
  return ok;
}
