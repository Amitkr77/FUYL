import { z } from "zod";
import { ingestOrderEvent, type StoreOrderEvent } from "@/server/orders";
import { env } from "@/server/env";
import { firstDelivery, forgetDelivery, hmacMatches } from "@/server/webhooks/verify";

/**
 * Store-agnostic order webhook for WooCommerce or a custom store.
 * Sign the raw body: X-FUYL-Signature: hex(HMAC-SHA256(body, STORE_WEBHOOK_SECRET)).
 */
const schema = z.discriminatedUnion("type", [
  z.object({
    id: z.string().min(1).max(100),
    type: z.literal("order.placed"),
    order: z.object({
      id: z.string().min(1).max(64),
      placedAt: z.iso.datetime({ offset: true }),
      customer: z.object({
        firstName: z.string().max(60),
        city: z.string().max(60),
        phone: z.string().max(20).optional(),
        email: z.string().max(120).optional(),
        address: z.string().max(300).optional(),
      }),
      product: z.string().max(120),
      units: z.number().int().min(1).max(100),
      netValue: z.number().min(0).max(10_000_000),
      code: z.string().max(40).optional(),
      ref: z.string().max(40).optional(),
    }),
  }),
  z.object({
    id: z.string().min(1).max(100),
    type: z.enum(["order.delivered", "order.returned"]),
    order: z.object({ id: z.string().min(1).max(64), at: z.iso.datetime({ offset: true }) }),
  }),
]);

export async function POST(req: Request) {
  const secret = env().STORE_WEBHOOK_SECRET;
  if (!secret) return Response.json({ error: "Order webhooks are not configured" }, { status: 503 });
  const raw = await req.text();
  if (!hmacMatches(raw, secret, req.headers.get("x-fuyl-signature"), "hex")) return Response.json({ error: "Bad signature" }, { status: 401 });

  let parsed: z.infer<typeof schema>;
  try {
    const p = schema.safeParse(JSON.parse(raw));
    if (!p.success) return Response.json({ error: p.error.issues[0]?.message ?? "Invalid payload" }, { status: 400 });
    parsed = p.data;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!(await firstDelivery(parsed.id, "store", parsed.type))) return Response.json({ ok: true, duplicate: true });

  const ev: StoreOrderEvent =
    parsed.type === "order.placed"
      ? { kind: "placed", storeOrderId: parsed.order.id, at: new Date(parsed.order.placedAt), ...parsed.order }
      : parsed.type === "order.delivered"
        ? { kind: "delivered", storeOrderId: parsed.order.id, at: new Date(parsed.order.at) }
        : { kind: "returned", storeOrderId: parsed.order.id, at: new Date(parsed.order.at) };
  try {
    const result = await ingestOrderEvent(ev, "store");
    if (result.status === "unknown_order") {
      // Delivered or returned before the order itself reached us: ask the store to retry later.
      await forgetDelivery(parsed.id, "store");
      return Response.json({ ok: false, error: "Order not found yet; retry later" }, { status: 409 });
    }
    return Response.json({ ok: true, ...result });
  } catch (err) {
    await forgetDelivery(parsed.id, "store");
    console.error("[webhook:orders]", err);
    return Response.json({ error: "Could not process" }, { status: 500 });
  }
}
