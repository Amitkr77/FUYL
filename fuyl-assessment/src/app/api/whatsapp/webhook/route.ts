import { connectDB } from "@/lib/db";
import { validSignature } from "@/lib/whatsapp/meta";
import { getWhatsAppConfig, saveWhatsAppState } from "@/lib/whatsapp/settings";
import { Delivery } from "@/models/std";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * WhatsApp updates for the report messages: delivery (sent → delivered → read,
 * or failed) and template review results. Meta allows one webhook URL per app
 * and it belongs to the expert portal, which forwards the updates that aren't
 * its own here (WHATSAPP_FORWARD_URL there) with Meta's body and signature
 * unchanged. Every POST must carry a valid signature made with the app secret.
 */

/** A status may only move forward: a late "delivered" must not overwrite "read". */
const FROM: Record<string, string[]> = {
  sent: ["logged"],
  delivered: ["logged", "sent"],
  read: ["logged", "sent", "delivered"],
  failed: ["logged", "sent"],
};

interface StatusUpdate {
  id?: string;
  status?: string;
  errors?: { code?: number; title?: string; message?: string; error_data?: { details?: string } }[];
}
interface TemplateUpdate {
  event?: string;
  message_template_id?: number | string;
  message_template_name?: string;
  message_template_language?: string;
  reason?: string;
}
interface Payload {
  object?: string;
  entry?: { changes?: { field?: string; value?: { statuses?: StatusUpdate[] } & TemplateUpdate }[] }[];
}

export async function POST(req: Request) {
  const raw = await req.text();
  const c = await getWhatsAppConfig();
  if (!c.appSecret) {
    console.warn("[whatsapp-webhook] app secret not saved in Admin → WhatsApp; update ignored");
    return new Response("Not configured", { status: 403 });
  }
  if (!validSignature(raw, req.headers.get("x-hub-signature-256"), c.appSecret)) return new Response("Bad signature", { status: 401 });

  let body: Payload;
  try {
    body = JSON.parse(raw) as Payload;
  } catch {
    return new Response("Bad request", { status: 400 });
  }

  await connectDB();
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const v = change.value;
      if (!v) continue;
      if (change.field === "messages") {
        for (const s of v.statuses ?? []) {
          if (!s.id || !s.status || !FROM[s.status]) continue;
          const err = s.errors?.[0];
          const error = err ? [err.title || err.message, err.error_data?.details, err.code ? `code ${err.code}` : ""].filter(Boolean).join(" · ").slice(0, 300) : undefined;
          await Delivery.updateOne(
            { providerId: s.id, channel: "whatsapp", status: { $in: FROM[s.status] } },
            { $set: { status: s.status, ...(s.status === "failed" && error ? { error } : {}) } },
          );
        }
      } else if (change.field === "message_template_status_update") {
        if (v.message_template_name === c.templateName && (!v.message_template_language || v.message_template_language === c.templateLanguage) && v.event) {
          await saveWhatsAppState({
            template: {
              ...c.template,
              ...(v.message_template_id ? { id: String(v.message_template_id) } : {}),
              status: v.event,
              ...(v.reason && v.reason !== "NONE" ? { rejectedReason: v.reason } : { rejectedReason: undefined }),
              syncedAt: new Date().toISOString(),
            },
          });
        }
      }
    }
  }
  return new Response("OK", { status: 200 });
}
