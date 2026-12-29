import { timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { env } from "@/server/env";
import { forwardWhatsAppWebhook } from "@/server/webhooks/forward";
import { hmacMatches } from "@/server/webhooks/verify";
import { handleWhatsApp, type WaPayload } from "@/server/webhooks/whatsapp";

function same(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Meta's one-time check when you save the webhook: echo hub.challenge if the verify token matches. */
export async function GET(req: Request) {
  const token = env().WHATSAPP_VERIFY_TOKEN;
  if (!token) return new Response("WHATSAPP_VERIFY_TOKEN is not set", { status: 503 });
  const q = new URL(req.url).searchParams;
  if (q.get("hub.mode") === "subscribe" && same(q.get("hub.verify_token") ?? "", token)) {
    return new Response(q.get("hub.challenge") ?? "", { status: 200, headers: { "content-type": "text/plain" } });
  }
  return new Response("Verify token does not match", { status: 403 });
}

/** Delivery statuses and incoming messages, signed with X-Hub-Signature-256 (sha256=hex HMAC with the app secret). */
export async function POST(req: Request) {
  const secret = env().WHATSAPP_APP_SECRET;
  if (!secret) return Response.json({ error: "WHATSAPP_APP_SECRET is not set" }, { status: 503 });
  const raw = await req.text();
  const sig = req.headers.get("x-hub-signature-256")?.replace(/^sha256=/, "") ?? null;
  if (!hmacMatches(raw, secret, sig, "hex")) return Response.json({ error: "Bad signature" }, { status: 401 });
  let body: WaPayload;
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (body.object !== "whatsapp_business_account") return Response.json({ ok: true, ignored: body.object ?? "unknown" });
  try {
    const result = await handleWhatsApp(body);
    // Updates for the assessment's report messages: pass the signed body on, after answering Meta.
    const to = env().WHATSAPP_FORWARD_URL;
    if (result.forward && to) after(() => forwardWhatsAppWebhook(to, raw, req.headers.get("x-hub-signature-256") ?? ""));
    return Response.json({ ok: true, ...result });
  } catch (err) {
    // A 500 makes Meta retry later; incoming messages are de-duplicated by id.
    console.error("[webhook:whatsapp]", err);
    return Response.json({ error: "Could not process" }, { status: 500 });
  }
}
