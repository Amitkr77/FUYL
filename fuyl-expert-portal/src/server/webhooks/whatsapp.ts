import "server-only";
import { newId } from "../crypto";
import { connectDB } from "../db";
import { env } from "../env";
import { notify } from "../messaging";
import { NotificationModel } from "../models";
import { getSettings } from "../settings";
import { firstDelivery, forgetDelivery } from "./verify";

/**
 * Meta WhatsApp Cloud API webhooks (field "messages"): delivery statuses for
 * the messages FUYL sends, and messages people send to FUYL's number.
 * https://developers.facebook.com/docs/whatsapp/cloud-api/webhooks/components
 */

interface WaStatus {
  id?: string;
  status?: string;
  timestamp?: string;
  errors?: { code?: number; title?: string; message?: string; error_data?: { details?: string } }[];
}
interface WaMessage {
  id?: string;
  from?: string;
  type?: string;
  text?: { body?: string };
  button?: { text?: string };
  interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
  reaction?: { emoji?: string };
}
interface WaValue {
  metadata?: { phone_number_id?: string };
  contacts?: { wa_id?: string; profile?: { name?: string } }[];
  statuses?: WaStatus[];
  messages?: WaMessage[];
}
export interface WaPayload {
  object?: string;
  entry?: { changes?: { field?: string; value?: WaValue }[] }[];
}

const at = (ts?: string) => (ts && /^\d+$/.test(ts) ? new Date(Number(ts) * 1000) : new Date());

/** What the person sent, as readable text. */
export function messageText(m: WaMessage): string {
  if (m.text?.body) return m.text.body;
  if (m.button?.text) return m.button.text;
  const i = m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title;
  if (i) return i;
  if (m.type === "reaction") return `Reacted ${m.reaction?.emoji ?? ""}`.trim();
  return `[${m.type ?? "message"}]`;
}

export async function applyStatus(s: WaStatus): Promise<boolean> {
  if (!s.id || !s.status) return false;
  const when = at(s.timestamp);
  if (s.status === "delivered") {
    // Statuses can arrive out of order: never step "read" back to "delivered".
    const r = await NotificationModel.updateOne({ providerId: s.id, delivery: { $ne: "read" } }, { $set: { delivery: "delivered", deliveredAt: when } });
    return r.matchedCount > 0;
  }
  if (s.status === "read") {
    const r = await NotificationModel.updateOne({ providerId: s.id }, { $set: { delivery: "read", readAt: when } });
    return r.matchedCount > 0;
  }
  if (s.status === "failed") {
    const e = s.errors?.[0];
    const error = [e?.title ?? "WhatsApp couldn't deliver this message", e?.error_data?.details, e?.code ? `(code ${e.code})` : ""].filter(Boolean).join(" ").slice(0, 500);
    // Meta has given up on it (number not on WhatsApp, blocked, template paused...): don't resend automatically.
    const r = await NotificationModel.updateOne({ providerId: s.id }, { $set: { status: "failed", error, attempts: 3 } });
    return r.matchedCount > 0;
  }
  return false; // "sent" is already recorded when the API accepted the message.
}

export async function recordIncoming(m: WaMessage, name?: string): Promise<boolean> {
  if (!m.id || !m.from) return false;
  if (!(await firstDelivery(m.id, "whatsapp", "message"))) return false;
  const from = `+${m.from.replace(/^\+/, "")}`;
  const text = messageText(m).slice(0, 4000);
  const senderName = (name ?? "").slice(0, 120) || "Someone";
  try {
    await NotificationModel.create({ _id: newId("ntf"), templateId: "whatsapp.incoming", channel: "whatsapp", recipient: from, status: "received", attempts: 0, providerId: m.id, text, senderName, sentAt: new Date() });
  } catch (err) {
    await forgetDelivery(m.id, "whatsapp"); // so Meta's retry is processed
    throw err;
  }
  const settings = await getSettings();
  await notify("support.whatsapp_reply.email", settings.supportEmail, { senderName, from, text, link: `${env().APP_URL}/admin/messages?status=received` });
  return true;
}

export async function handleWhatsApp(body: WaPayload): Promise<{ statuses: number; messages: number }> {
  await connectDB();
  const mine = env().WHATSAPP_PHONE_NUMBER_ID;
  let statuses = 0;
  let messages = 0;
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.field !== "messages" || !change.value) continue;
      const v = change.value;
      // Ignore events for other numbers on the same Meta account.
      if (mine && v.metadata?.phone_number_id && v.metadata.phone_number_id !== mine) continue;
      for (const s of v.statuses ?? []) if (await applyStatus(s)) statuses++;
      for (const m of v.messages ?? []) {
        const name = v.contacts?.find((c) => c.wa_id === m.from)?.profile?.name;
        if (await recordIncoming(m, name)) messages++;
      }
    }
  }
  return { statuses, messages };
}
