import "server-only";
import { audit } from "./audit";
import { connectDB } from "./db";
import { ExpertModel, OrderModel } from "./models";
import { ingestOrderEvent, type StoreOrderEvent } from "./orders";
import { ShopifyError, shopifyConnected, shopifyGql } from "./shopify-client";
import { fromShopify } from "./webhooks/shopify";

/**
 * Reading orders back from Shopify, for two jobs:
 *   - order sync: replay recent orders through the same path as the webhooks, so an order the
 *     webhook missed is still attributed (placed, then delivered or returned);
 *   - coupon usage: for each expert code, the Shopify orders that used it and whether the portal has them.
 * With read_orders Shopify returns the last 60 days of orders (read_all_orders for older ones).
 */

type Money = { shopMoney: { amount: string } };
interface GqlOrder {
  legacyResourceId: string;
  name: string;
  createdAt: string;
  cancelledAt: string | null;
  discountCodes: string[];
  taxesIncluded: boolean;
  displayFinancialStatus: string | null;
  currentSubtotalPriceSet: Money;
  currentTotalTaxSet: Money;
  shippingLines?: { nodes: { taxLines: { priceSet: Money }[] }[] };
  customAttributes: { key: string; value: string | null }[];
  fulfillments: { displayStatus: string | null; deliveredAt: string | null; updatedAt: string }[];
  refunds: { createdAt: string; refundLineItems: { nodes: { subtotalSet: Money }[] } }[];
  lineItems: { nodes: { title: string; name?: string; variantTitle?: string | null; quantity: number; originalUnitPriceSet: Money; discountAllocations: { allocatedAmountSet: Money }[] }[] };
  // Protected customer fields: only when the app is approved for them.
  email?: string | null;
  phone?: string | null;
  customer?: { firstName: string | null } | null;
  shippingAddress?: { firstName: string | null; city: string | null; address1: string | null; zip: string | null; phone: string | null } | null;
  billingAddress?: { city: string | null } | null;
  customerJourneySummary?: { lastVisit: { landingPage: string | null } | null } | null;
}

const BASE = `legacyResourceId name createdAt cancelledAt discountCodes taxesIncluded displayFinancialStatus
  currentSubtotalPriceSet { shopMoney { amount } } currentTotalTaxSet { shopMoney { amount } }
  shippingLines(first: 5) { nodes { taxLines { priceSet { shopMoney { amount } } } } }
  customAttributes { key value }
  fulfillments(first: 10) { displayStatus deliveredAt updatedAt }
  refunds(first: 10) { createdAt refundLineItems(first: 50) { nodes { subtotalSet { shopMoney { amount } } } } }
  lineItems(first: 50) { nodes { title name variantTitle quantity originalUnitPriceSet { shopMoney { amount } } discountAllocations { allocatedAmountSet { shopMoney { amount } } } } }`;
const CUSTOMER = `email phone customer { firstName } shippingAddress { firstName city address1 zip phone } billingAddress { city }`;
const JOURNEY = `customerJourneySummary { lastVisit { landingPage } }`;

/** Richest first; a level Shopify refuses (ACCESS_DENIED) falls back to the next. */
/** Email and phone on the order itself: allowed with protected customer data, without read_customers or address access. */
const CONTACT = `email phone`;
const LEVELS = [`${BASE} ${CUSTOMER} ${JOURNEY}`, `${BASE} ${CUSTOMER}`, `${BASE} ${CONTACT} ${JOURNEY}`, `${BASE} ${CONTACT}`, BASE];
let level = 0;

/** Shopify's message when the app isn't approved to read orders at all. */
export const ORDERS_DENIED =
  "Shopify isn't letting the app read orders yet. In the Shopify Dev Dashboard, open the app, request protected customer data access, release the new version and approve it on the store.";

async function ordersPage(q: string, after: string | null, first: number): Promise<{ nodes: GqlOrder[]; next: string | null }> {
  for (;;) {
    try {
      const d = await shopifyGql<{ orders: { nodes: GqlOrder[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } } }>(
        `query ($q: String!, $after: String, $first: Int!) { orders(first: $first, after: $after, query: $q, sortKey: CREATED_AT) { nodes { ${LEVELS[level]} } pageInfo { hasNextPage endCursor } } }`,
        { q, after, first },
      );
      return { nodes: d.orders.nodes, next: d.orders.pageInfo.hasNextPage ? d.orders.pageInfo.endCursor : null };
    } catch (err) {
      if (err instanceof ShopifyError && err.code === "ACCESS_DENIED") {
        if (level < LEVELS.length - 1) {
          level++;
          continue;
        }
        throw new ShopifyError(ORDERS_DENIED, "ACCESS_DENIED");
      }
      throw err;
    }
  }
}

/**
 * Shopify answers a filtered search with an empty list, not an error, when the app can't read orders.
 * Read one order without a filter first, so "no orders" is never confused with "not allowed".
 */
async function assertOrdersReadable() {
  try {
    await shopifyGql<unknown>(`{ orders(first: 1) { nodes { legacyResourceId } } }`);
  } catch (err) {
    if (err instanceof ShopifyError && err.code === "ACCESS_DENIED") throw new ShopifyError(ORDERS_DENIED, "ACCESS_DENIED");
    throw err;
  }
}

const amount = (m?: Money) => m?.shopMoney.amount ?? "0";

/** The order as the webhook would have sent it, so both paths attribute it the same way. */
export function asWebhookOrder(o: GqlOrder): Record<string, unknown> {
  const landing = o.customerJourneySummary?.lastVisit?.landingPage ?? null;
  return {
    id: o.legacyResourceId,
    created_at: o.createdAt,
    cancelled_at: o.cancelledAt,
    email: o.email ?? null,
    phone: o.phone ?? null,
    customer: o.customer ? { first_name: o.customer.firstName } : null,
    shipping_address: o.shippingAddress
      ? { first_name: o.shippingAddress.firstName, city: o.shippingAddress.city, address1: o.shippingAddress.address1, zip: o.shippingAddress.zip, phone: o.shippingAddress.phone }
      : null,
    billing_address: o.billingAddress ? { city: o.billingAddress.city } : null,
    discount_codes: o.discountCodes.map((code) => ({ code })),
    line_items: o.lineItems.nodes.map((l) => ({
      title: l.title,
      name: l.name ?? null,
      variant_title: l.variantTitle ?? null,
      quantity: l.quantity,
      price: amount(l.originalUnitPriceSet),
      discount_allocations: l.discountAllocations.map((d) => ({ amount: amount(d.allocatedAmountSet) })),
    })),
    current_subtotal_price: amount(o.currentSubtotalPriceSet),
    current_total_tax: amount(o.currentTotalTaxSet),
    taxes_included: o.taxesIncluded,
    shipping_lines: o.shippingLines?.nodes.map((l) => ({ tax_lines: l.taxLines.map((t) => ({ price: amount(t.priceSet) })) })),
    note_attributes: o.customAttributes.map((a) => ({ name: a.key, value: a.value ?? "" })),
    landing_site: landing,
  };
}

/** The events one Shopify order implies: placed, then delivered and/or returned. */
export function eventsOf(o: GqlOrder): StoreOrderEvent[] {
  const placed = fromShopify("orders/create", asWebhookOrder(o));
  if (!placed) return [];
  const out: StoreOrderEvent[] = [placed];
  const delivered = o.fulfillments.find((f) => f.displayStatus === "DELIVERED");
  if (delivered) out.push({ kind: "delivered", storeOrderId: o.legacyResourceId, at: new Date(delivered.deliveredAt ?? delivered.updatedAt) });
  if (o.cancelledAt) out.push({ kind: "returned", storeOrderId: o.legacyResourceId, at: new Date(o.cancelledAt) });
  else {
    const goods = o.refunds.flatMap((r) => r.refundLineItems.nodes.map((n) => Number.parseFloat(amount(n.subtotalSet)) || 0));
    if (goods.length) {
      const last = o.refunds.map((r) => r.createdAt).sort().at(-1)!;
      out.push({ kind: "returned", storeOrderId: o.legacyResourceId, at: new Date(last), refundedValue: goods.reduce((s, v) => s + v, 0) });
    }
  }
  return out;
}

export interface OrderSyncResult {
  ok: boolean;
  error?: string;
  /** Orders read from Shopify. */
  seen: number;
  /** New in the portal; of those, credited to an expert. */
  added: number;
  credited: number;
  /** Already there, moved to delivered or returned. */
  updated: number;
  /** Customer details weren't available, so self-order and lead matching only used the code and link. */
  limited: boolean;
}

/** Replay the last `days` days of Shopify orders through the webhook path. Safe to run again: known orders are skipped. */
export async function syncShopifyOrders({ days = 60, actor = "system", maxOrders = 5000 }: { days?: number; actor?: string; maxOrders?: number } = {}): Promise<OrderSyncResult> {
  const out: OrderSyncResult = { ok: true, seen: 0, added: 0, credited: 0, updated: 0, limited: false };
  if (!shopifyConnected()) return { ...out, ok: false, error: "Shopify isn't connected. Set SHOPIFY_STORE_DOMAIN and the app's client ID and secret." };
  await connectDB();
  const since = new Date(Date.now() - Math.min(Math.max(days, 1), 60) * 86_400_000);
  let after: string | null = null;
  try {
    await assertOrdersReadable();
    do {
      const page = await ordersPage(`created_at:>=${since.toISOString()}`, after, 100);
      for (const o of page.nodes) {
        out.seen++;
        for (const ev of eventsOf(o)) {
          const r = await ingestOrderEvent(ev, actor);
          if (ev.kind === "placed" && r.status === "created") {
            out.added++;
            if (r.expertId) out.credited++;
          } else if (ev.kind !== "placed" && r.status === "updated") out.updated++;
        }
      }
      after = page.next;
    } while (after && out.seen < maxOrders);
  } catch (err) {
    out.ok = false;
    out.error = err instanceof Error ? err.message : String(err);
  }
  out.limited = level === LEVELS.length - 1; // no email or phone: matched on codes and links only
  await audit({ actor, action: "shopify.orders_synced", object: "shopify", after: { days, ...out } });
  return out;
}

/* ------------------------------ Coupon usage ------------------------------ */

export interface CouponOrder {
  storeOrderId: string;
  name: string;
  placedAt: string;
  value: number;
  status: string;
  cancelled: boolean;
  /** How the portal holds it: credited to this code's expert, someone else, nobody, or not at all yet. */
  portal: "credited" | "other_expert" | "not_credited" | "missing";
  commission?: number;
  rule?: string;
}

export interface CouponRow {
  expertId: string;
  expertName: string;
  expertStatus: string;
  code: string;
  /** main: their code; campaign: an extra code; proposed: not live until approval. */
  kind: "main" | "campaign" | "proposed";
  orders: CouponOrder[];
  error?: string;
}

export interface CouponUsage {
  connected: boolean;
  error?: string;
  rows: CouponRow[];
}

/** Every expert code and the Shopify orders (last 60 days) that used it. */
export async function couponUsage(): Promise<CouponUsage> {
  if (!shopifyConnected()) return { connected: false, rows: [] };
  await connectDB();
  const experts = await ExpertModel.find(
    { $or: [{ code: { $exists: true } }, { proposedCode: { $exists: true } }, { "extraCodes.0": { $exists: true } }] },
    { fullName: 1, status: 1, code: 1, proposedCode: 1, extraCodes: 1 },
  ).lean<{ _id: string; fullName: string; status: string; code?: string; proposedCode?: string; extraCodes?: string[] }[]>();
  const wanted: Omit<CouponRow, "orders">[] = experts.flatMap((e) => [
    ...(e.code ? [{ code: e.code, kind: "main" as const }] : e.proposedCode ? [{ code: e.proposedCode, kind: "proposed" as const }] : []),
    ...(e.extraCodes ?? []).map((code) => ({ code, kind: "campaign" as const })),
  ].map((c) => ({ ...c, expertId: e._id, expertName: e.fullName, expertStatus: e.status })));

  try {
    await assertOrdersReadable();
  } catch (err) {
    return { connected: true, error: err instanceof Error ? err.message : String(err), rows: [] };
  }
  const rows: CouponRow[] = [];
  for (const w of wanted) {
    try {
      const nodes: GqlOrder[] = [];
      let after: string | null = null;
      do {
        const page = await ordersPage(`discount_code:${w.code}`, after, 100);
        nodes.push(...page.nodes);
        after = page.next;
      } while (after && nodes.length < 500);
      // Shopify's search can be loose; keep orders that really carry this code.
      const used = nodes.filter((o) => o.discountCodes.some((c) => c.toUpperCase() === w.code.toUpperCase()));
      rows.push({ ...w, orders: await withPortalState(used, w.expertId) });
    } catch (err) {
      if (err instanceof ShopifyError && err.code === "ACCESS_DENIED") return { connected: true, error: err.message, rows: [] };
      rows.push({ ...w, orders: [], error: err instanceof Error ? err.message : String(err) });
    }
  }
  return { connected: true, rows };
}

async function withPortalState(orders: GqlOrder[], expertId: string): Promise<CouponOrder[]> {
  const held = new Map(
    (
      await OrderModel.find({ storeOrderId: { $in: orders.map((o) => o.legacyResourceId) } }, { storeOrderId: 1, expertId: 1, commission: 1, rule: 1 }).lean<
        { storeOrderId: string; expertId?: string; commission?: number; rule?: string }[]
      >()
    ).map((x) => [x.storeOrderId, x]),
  );
  return orders
    .map((o) => {
      const p = held.get(o.legacyResourceId);
      return {
        storeOrderId: o.legacyResourceId,
        name: o.name,
        placedAt: o.createdAt,
        value: Math.round(Number.parseFloat(amount(o.currentSubtotalPriceSet)) || 0),
        status: o.displayFinancialStatus ?? "",
        cancelled: Boolean(o.cancelledAt),
        portal: !p ? ("missing" as const) : p.expertId === expertId ? ("credited" as const) : p.expertId ? ("other_expert" as const) : ("not_credited" as const),
        commission: p?.commission,
        rule: p?.rule,
      };
    })
    .sort((a, b) => b.placedAt.localeCompare(a.placedAt));
}
