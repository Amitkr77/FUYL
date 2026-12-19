import "server-only";
import { env } from "@/lib/env";

/**
 * WhatsApp delivery through a Meta partner (Interakt, AiSensy or Gupshup —
 * founders' choice, Data, Consent and Delivery v1). One approved utility
 * template: "Hi {name}, your FUYL Wellness Report is ready. Wellness Score:
 * {score}. View it here: {link}", with the PDF attached.
 *
 * Until the partner is chosen and the template approved, WHATSAPP_PROVIDER is
 * "log": nothing is sent and the delivery is recorded as "logged" (the
 * message itself is never logged; it carries health information).
 */
export interface WhatsAppMessage {
  to: string; // E.164
  name: string;
  score: number;
  link: string;
  pdf?: { filename: string; content: Buffer };
}

export type WhatsAppOutcome = { status: "sent"; id?: string } | { status: "logged" } | { status: "failed"; error: string };

export async function sendWhatsApp(msg: WhatsAppMessage): Promise<WhatsAppOutcome> {
  const { WHATSAPP_PROVIDER, WHATSAPP_API_KEY, WHATSAPP_TEMPLATE } = env();
  if (WHATSAPP_PROVIDER === "log") {
    console.info(`[whatsapp] provider not set up — report message to ${msg.to.slice(0, 5)}••••• not sent`);
    return { status: "logged" };
  }
  if (!WHATSAPP_API_KEY || !WHATSAPP_TEMPLATE) return { status: "failed", error: `${WHATSAPP_PROVIDER}: WHATSAPP_API_KEY and WHATSAPP_TEMPLATE are required` };
  // Each partner has its own template-send API; add the chosen one here once its account and template are live.
  return { status: "failed", error: `${WHATSAPP_PROVIDER}: sending is not built yet (waiting for the partner account and approved template)` };
}
