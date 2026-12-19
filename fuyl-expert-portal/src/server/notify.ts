import "server-only";
import { showCodes } from "./env";
import { notify } from "./messaging";

export type Delivery = { status: "sent" } | { status: "logged" } | { status: "failed"; error: string };

/**
 * One-time codes go out on WhatsApp through the approved authentication
 * template. In development (WHATSAPP_PROVIDER=log) the code is printed to
 * the server console instead.
 */
export async function sendOtpMessage(phone: string, code: string, purpose: string): Promise<Delivery> {
  if (showCodes()) console.info(`[otp] ${purpose} ${phone} → ${code}`);
  const r = await notify("otp.whatsapp", phone, { code });
  return r.status === "failed" ? { status: "failed", error: r.error } : { status: r.status };
}
