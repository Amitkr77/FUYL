import "server-only";
import { MetaError, sendMessage, templateMessage, uploadMedia } from "./meta";
import { getWhatsAppConfig, missingForSending } from "./settings";

/**
 * Report delivery on WhatsApp (Meta Cloud API, set up in /admin → WhatsApp):
 * the approved template, with the PDF in the header, the first name and score
 * in the text, and a button to the report page.
 *
 * Until sending is switched on and the details are complete, nothing is sent
 * and the delivery is recorded as "logged". The message itself is never
 * logged; it carries health information.
 */
export interface WhatsAppMessage {
  to: string; // E.164
  name: string;
  score: number;
  /** The report link's token (the template's button adds it to the report URL). */
  token: string;
  pdf?: { filename: string; content: Buffer };
}

export type WhatsAppOutcome = { status: "sent"; id?: string } | { status: "logged" } | { status: "failed"; error: string };

export async function sendWhatsApp(msg: WhatsAppMessage): Promise<WhatsAppOutcome> {
  const c = await getWhatsAppConfig();
  if (!c.enabled || missingForSending(c).length) {
    console.info(`[whatsapp] not switched on or not set up — report message to ${msg.to.slice(0, 5)}••••• not sent`);
    return { status: "logged" };
  }
  if (!msg.pdf) return { status: "failed", error: "The PDF could not be made, and the template needs it." };
  try {
    const auth = { apiVersion: c.apiVersion, accessToken: c.accessToken! };
    const mediaId = await uploadMedia(auth, c.phoneNumberId, msg.pdf.content, msg.pdf.filename);
    const id = await sendMessage(
      auth,
      c.phoneNumberId,
      templateMessage({ to: msg.to, template: c.templateName, language: c.templateLanguage, name: msg.name, score: msg.score, token: msg.token, mediaId, filename: msg.pdf.filename }),
    );
    return { status: "sent", ...(id ? { id } : {}) };
  } catch (e) {
    const error = e instanceof MetaError ? `Meta: ${e.message}${e.code ? ` (code ${e.code})` : ""}` : e instanceof Error ? e.message : String(e);
    console.warn("[whatsapp] send failed:", error);
    return { status: "failed", error };
  }
}
