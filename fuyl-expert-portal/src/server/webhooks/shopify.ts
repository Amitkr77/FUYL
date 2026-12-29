import "server-only";
import { PRODUCT, packSize, productOf } from "@/lib/products";
import type { StoreOrderEvent } from "../orders";

/** The parts of Shopify's order payload the portal reads. */
interface ShopifyOrder {
  id: number | string;
  created_at?: string;
  cancelled_at?: string | null;
  email?: string | null;
  phone?: string | null;
  customer?: { first_name?: string | null; email?: string | null; phone?: string | null } | null;
  shipping_address?: { first_name?: string | null; city?: string | null; address1?: string | null; zip?: string | null; phone?: string | null } | null;
  billing_address?: { city?: string | null } | null;
  discount_codes?: { code: string }[];
  line_items?: { title?: string; variant_title?: string | null; name?: string | null; quantity?: number; price?: string; total_discount?: string; discount_allocations?: { amount?: string }[] }[];
  current_subtotal_price?: string;
  subtotal_price?: string;
  total_tax?: string;
  current_total_tax?: string;
  taxes_included?: boolean;
  /** GST on shipping is part of total_tax but shipping isn't part of the commission base. */
  shipping_lines?: { tax_lines?: { price?: string }[] }[];
  note_attributes?: { name: string; value: string }[];
  landing_site?: string | null;
}

const num = (v?: string) => (v ? Number.parseFloat(v) || 0 : 0);

function refOf(o: ShopifyOrder): string | undefined {
  const attr = o.note_attributes?.find((a) => ["ref", "fuyl_ref", "referral"].includes(a.name.toLowerCase()));
  if (attr?.value) return attr.value;
  if (o.landing_site) {
    try {
      return new URL(o.landing_site, "https://fuyl.in").searchParams.get("ref") ?? undefined;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

/**
 * Split the order's commission base across its products, in proportion to
 * each line's price after its own discounts (so order-level discounts, GST
 * and shipping are shared out the same way as for the whole order).
 */
export function linesOf(items: NonNullable<ShopifyOrder["line_items"]>, net: number) {
  const gross = items.map((i) => {
    const before = num(i.price) * (i.quantity ?? 1);
    const off = i.discount_allocations?.length ? i.discount_allocations.reduce((s, d) => s + num(d.amount), 0) : num(i.total_discount);
    return Math.max(0, before - off);
  });
  const total = gross.reduce((s, g) => s + g, 0);
  const share = gross.map((g) => (total ? (net * g) / total : net / items.length));
  // Whole rupees that add up exactly to the order's base: rounding is settled on the largest line.
  const values = share.map((v) => Math.round(v));
  const largest = share.indexOf(Math.max(...share));
  if (largest >= 0) values[largest] += Math.round(net) - values.reduce((s, v) => s + v, 0);
  return items.map((i, k) => ({
    product: productOf(i.title),
    title: (i.title ?? "Item").slice(0, 80),
    // A "Pack of 2" counts as 2 boxes, so a flat fee per box pays for both.
    units: (i.quantity ?? 1) * packSize(i.variant_title, i.name),
    netValue: values[k],
    // The % commission base: the line's price before any discount (shop prices include GST).
    grossValue: Math.round(num(i.price) * (i.quantity ?? 1)),
  }));
}

/**
 * Map a Shopify webhook to an order event.
 *   orders/create          → placed
 *   fulfillments/create|update with shipment_status "delivered" → delivered
 *   orders/cancelled → returned (commission reversed)
 *   refunds/create → returned only when the goods refunded cover the order; shipping-only
 *                    or partial refunds keep the commission (recorded in the audit log)
 * % commission is paid on the products' price before any discount (grossValue;
 * shop prices include GST). netValue, the subtotal after discounts less GST and
 * without shipping, is kept to tell a full refund from a partial one.
 */
export function fromShopify(topic: string, body: Record<string, unknown>): StoreOrderEvent | null {
  if (topic === "orders/create" || topic === "orders/paid") {
    if (topic === "orders/paid") return null; // orders/create already recorded it (COD included)
    const o = body as unknown as ShopifyOrder;
    const subtotal = num(o.current_subtotal_price ?? o.subtotal_price);
    // Only the GST inside the products' prices comes off: total_tax also has the GST on shipping, which isn't in the subtotal.
    const shippingTax = (o.shipping_lines ?? []).reduce((s, l) => s + (l.tax_lines ?? []).reduce((t, x) => t + num(x.price), 0), 0);
    const tax = Math.max(0, num(o.current_total_tax ?? o.total_tax) - shippingTax);
    const net = o.taxes_included ? subtotal - tax : subtotal;
    const items = o.line_items ?? [];
    const addr = o.shipping_address;
    return {
      kind: "placed",
      storeOrderId: String(o.id),
      at: new Date(o.created_at ?? Date.now()),
      customer: {
        firstName: o.customer?.first_name ?? addr?.first_name ?? "Customer",
        city: addr?.city ?? o.billing_address?.city ?? "",
        phone: o.phone ?? o.customer?.phone ?? addr?.phone ?? undefined,
        email: o.email ?? o.customer?.email ?? undefined,
        address: addr ? `${addr.address1 ?? ""} ${addr.zip ?? ""}` : undefined,
      },
      product: items[0]?.title ?? PRODUCT,
      lines: linesOf(items, Math.max(0, net)),
      grossValue: Math.round(items.reduce((s, i) => s + num(i.price) * (i.quantity ?? 1), 0)),
      units: items.reduce((s, i) => s + (i.quantity ?? 0), 0) || 1,
      netValue: Math.max(0, net),
      code: o.discount_codes?.[0]?.code,
      ref: refOf(o),
    };
  }
  if (topic === "fulfillments/create" || topic === "fulfillments/update") {
    const f = body as { order_id?: number | string; shipment_status?: string | null; updated_at?: string };
    if (f.shipment_status !== "delivered" || !f.order_id) return null;
    return { kind: "delivered", storeOrderId: String(f.order_id), at: new Date(f.updated_at ?? Date.now()) };
  }
  if (topic === "orders/cancelled") {
    const o = body as unknown as ShopifyOrder;
    return { kind: "returned", storeOrderId: String(o.id), at: new Date(o.cancelled_at ?? Date.now()) };
  }
  if (topic === "refunds/create") {
    const r = body as {
      order_id?: number | string;
      created_at?: string;
      refund_line_items?: { subtotal?: number | string }[];
    };
    if (!r.order_id) return null;
    const items = r.refund_line_items ?? [];
    // No goods refunded (shipping or an amount only): nothing to reverse.
    if (!items.length) return null;
    const toNum = (v?: number | string) => (typeof v === "number" ? v : num(v));
    // Line subtotals may include GST when the shop's prices do; using them as they are errs towards
    // treating a refund as full, which is the safe side for clawing back commission.
    const refundedValue = items.reduce((s, i) => s + toNum(i.subtotal), 0);
    return { kind: "returned", storeOrderId: String(r.order_id), at: new Date(r.created_at ?? Date.now()), refundedValue };
  }
  return null;
}
