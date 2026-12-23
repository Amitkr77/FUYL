import { ingestOrderEvent } from "@/server/orders";
import { env } from "@/server/env";
import { firstDelivery, forgetDelivery, hmacMatches } from "@/server/webhooks/verify";
import { fromShopify } from "@/server/webhooks/shopify";

/** Shopify order webhooks, signed with X-Shopify-Hmac-Sha256 (base64 HMAC of the raw body). */
export async function POST(req: Request) {
  // Webhooks added in the store admin are signed with that page's key; webhooks an app subscribes to, with the app's client secret.
  const secrets = [env().SHOPIFY_WEBHOOK_SECRET, env().SHOPIFY_CLIENT_SECRET].filter(Boolean) as string[];
  if (!secrets.length) return Response.json({ error: "Shopify webhooks are not configured" }, { status: 503 });
  const raw = await req.text();
  const sig = req.headers.get("x-shopify-hmac-sha256");
  if (!secrets.some((s) => hmacMatches(raw, s, sig, "base64"))) return Response.json({ error: "Bad signature" }, { status: 401 });

  const topic = req.headers.get("x-shopify-topic") ?? "";
  const id = req.headers.get("x-shopify-webhook-id") ?? req.headers.get("x-shopify-event-id") ?? "";
  if (id && !(await firstDelivery(id, "shopify", topic))) return Response.json({ ok: true, duplicate: true });

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const ev = fromShopify(topic, body);
  if (!ev) return Response.json({ ok: true, ignored: topic });
  try {
    const result = await ingestOrderEvent(ev, "shopify");
    if (result.status === "unknown_order") {
      // Delivered or returned before the order itself reached us: ask the store to retry later.
      if (id) await forgetDelivery(id, "shopify");
      return Response.json({ ok: false, error: "Order not found yet; retry later" }, { status: 409 });
    }
    return Response.json({ ok: true, ...result });
  } catch (err) {
    // Let Shopify retry: forget this delivery so the retry is processed.
    if (id) await forgetDelivery(id, "shopify");
    console.error("[webhook:shopify]", err);
    return Response.json({ error: "Could not process" }, { status: 500 });
  }
}
