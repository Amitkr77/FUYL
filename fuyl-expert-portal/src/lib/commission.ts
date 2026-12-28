/**
 * Commission maths (spec Module 2 "Commission plan structure" and
 * Modules 5/7 "Order life cycle and commission status").
 *
 * Each product has its own block in the plan: a flat fee per unit sold, or a
 * % of the line's price before any discount (prices include GST), with
 * one rate for every customer (the expert's own or a FUYL Free Consultation
 * lead), a repeat rule and whether the discount code must be used. Returns, refunds and RTO
 * reverse the commission.
 */
import type { CommissionPlan, CommissionStatus, Order, OrderLine, ProductTerms } from "./domain/types";
import { productOf } from "./products";

const DAY = 86_400_000;

/**
 * A plan's product-wise commercials. Plans saved before products existed
 * have one FUYL Complete+ block, read from their older single-product fields.
 */
export function planProducts(plan: Pick<CommissionPlan, "products" | "feeType" | "flatFee" | "ownPercent" | "fuylLeadPercent" | "repeat">): ProductTerms[] {
  if (plan.products?.length) return plan.products;
  const flat = plan.feeType === "flat";
  return [
    {
      product: "complete",
      feeType: flat ? "flat" : "percent",
      own: flat ? plan.flatFee : plan.ownPercent,
      fuylLead: flat ? plan.flatFee : plan.ownPercent,
      repeat: plan.repeat,
      codeRequired: false,
    },
  ];
}

/** What a commission is worked out on: the order, split into product lines when the store sent them. */
export interface CommissionInput {
  source: Order["source"];
  isRepeat: boolean;
  netValue: number;
  /** The products' price before discount: the % base. Orders without it fall back to netValue. */
  grossValue?: number;
  placedAt?: string;
  /** The customer applied the expert's discount code on this order. Defaults to source === "code". */
  codeUsed?: boolean;
  lines?: Pick<OrderLine, "product" | "title" | "units" | "netValue" | "grossValue">[];
  product?: string;
  units?: number;
}

/** One product line's commission, in rupees (unrounded). */
export function lineCommission(t: ProductTerms, line: { units: number; netValue: number; grossValue?: number }, order: CommissionInput, firstOrderAt?: Date): number {
  const codeUsed = order.codeUsed ?? order.source === "code";
  if (order.source !== "fuyl_lead" && t.codeRequired && !codeUsed) return 0;
  // One rate for every customer. Where the customer came from is kept on the order for admins, not priced differently.
  let rate = t.own;
  if (order.isRepeat) {
    if (t.repeat.kind === "first_only") return 0;
    if (t.repeat.kind === "none_after" && firstOrderAt && order.placedAt) {
      const cutoff = new Date(firstOrderAt);
      cutoff.setUTCMonth(cutoff.getUTCMonth() + t.repeat.months);
      if (Date.parse(order.placedAt) >= cutoff.getTime()) return 0;
    }
    if (t.repeat.kind === "reduced") rate = t.feeType === "percent" ? t.repeat.percent : rate;
  }
  // % plans are paid on the price before the customer's discount; older orders recorded without it use what was paid.
  return t.feeType === "flat" ? rate * line.units : ((line.grossValue ?? line.netValue) * rate) / 100;
}

/**
 * Commission for an order, line by line: each product is paid on its own
 * block of the plan; products with no block earn nothing.
 */
export function orderCommission(plan: CommissionPlan, order: CommissionInput, firstOrderAt?: Date): { total: number; lines: OrderLine[] } {
  const blocks = planProducts(plan);
  const lines = order.lines?.length
    ? order.lines
    : [{ product: productOf(order.product) ?? "complete", title: order.product ?? "FUYL Complete+", units: order.units ?? 1, netValue: order.netValue, grossValue: order.grossValue }];
  const out = lines.map((l) => {
    const t = l.product ? blocks.find((b) => b.product === l.product) : undefined;
    return { product: l.product, title: l.title, units: l.units, netValue: l.netValue, ...(l.grossValue !== undefined ? { grossValue: l.grossValue } : {}), commission: t ? Math.round(lineCommission(t, l, order, firstOrderAt)) : 0 };
  });
  return { total: out.reduce((s, l) => s + l.commission, 0), lines: out };
}

/** Commission in whole rupees for one order. */
export function commissionFor(plan: CommissionPlan, order: CommissionInput): number {
  return orderCommission(plan, order).total;
}

/** Commission to freeze on an order when it is attributed (repeat windows need the customer's first order). */
export function frozenCommission(plan: CommissionPlan, order: CommissionInput, firstOrderAt?: Date): number {
  return orderCommission(plan, order, firstOrderAt).total;
}

/** Where the order is in its life cycle, as of `now`. */
export function commissionStatus(
  plan: CommissionPlan,
  order: Pick<Order, "state" | "deliveredAt" | "paidOutIn">,
  now: Date,
): CommissionStatus {
  if (order.state === "returned") return "reversed";
  if (order.paidOutIn) return "paid";
  if (order.state === "delivered" && order.deliveredAt) {
    const releaseAt = Date.parse(order.deliveredAt) + plan.holdDays * DAY;
    if (now.getTime() >= releaseAt) return "approved";
  }
  return "pending";
}

/** TDS on commission (Section 194H; currently 2%). Confirm rate and threshold with the CA. */
export const TDS_PERCENT = 2;

export function netAfterTds(gross: number, tdsPercent = TDS_PERCENT): { gross: number; tds: number; net: number } {
  const tds = Math.round((gross * tdsPercent) / 100);
  return { gross, tds, net: gross - tds };
}
