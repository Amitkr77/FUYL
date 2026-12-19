/**
 * Commission maths (spec Module 2 "Commission plan structure" and
 * Modules 5/7 "Order life cycle and commission status").
 *
 *   commission = flat fee + commission base × percentage
 *
 * The base is the order value after discount, excluding GST and shipping
 * (Order.netValue). Returns, refunds and RTO reverse the commission.
 */
import type { CommissionPlan, CommissionStatus, Order } from "./domain/types";

const DAY = 86_400_000;

export function ratePercent(plan: CommissionPlan, order: Pick<Order, "source" | "isRepeat">): number {
  const base = order.source === "fuyl_lead" ? plan.fuylLeadPercent : plan.ownPercent;
  if (!order.isRepeat) return base;
  switch (plan.repeat.kind) {
    case "same":
      return base;
    case "reduced":
      return plan.repeat.percent;
    case "none_after":
      // Month-window checks need the customer's first order date; treated as
      // eligible here and enforced at attribution time.
      return base;
  }
}

/** Commission in whole rupees for one order. */
export function commissionFor(plan: CommissionPlan, order: Pick<Order, "source" | "isRepeat" | "netValue">): number {
  const flat = plan.feeType === "percent" ? 0 : plan.flatFee;
  const pct = plan.feeType === "flat" ? 0 : ratePercent(plan, order);
  return Math.round(flat + (order.netValue * pct) / 100);
}

/**
 * Commission to freeze on an order when it is attributed. Applies the
 * "none after N months" repeat rule, which needs the customer's first order.
 */
export function frozenCommission(
  plan: CommissionPlan,
  order: Pick<Order, "source" | "isRepeat" | "netValue" | "placedAt">,
  firstOrderAt?: Date,
): number {
  if (order.isRepeat && plan.repeat.kind === "none_after" && firstOrderAt) {
    const cutoff = new Date(firstOrderAt);
    cutoff.setUTCMonth(cutoff.getUTCMonth() + plan.repeat.months);
    if (Date.parse(order.placedAt) >= cutoff.getTime()) return 0;
  }
  return commissionFor(plan, order);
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
