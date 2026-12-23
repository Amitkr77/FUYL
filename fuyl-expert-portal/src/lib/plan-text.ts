import type { CommissionPlan, ProductTerms, RepeatRule } from "./domain/types";
import { planProducts } from "./commission";
import { inr } from "./format";
import { productName } from "./products";

/** "10% of the order value" or "₹20 per unit sold". */
export const rateText = (t: Pick<ProductTerms, "feeType">, value: number) => (t.feeType === "flat" ? `${inr(value)} per unit sold` : `${value}% of the order value`);

export function repeatText(r: RepeatRule): string {
  if (r.kind === "first_only") return "One time: the customer's first order only";
  if (r.kind === "none_after") return `Repeat orders for ${r.months} month${r.months === 1 ? "" : "s"} after the customer's first order`;
  if (r.kind === "reduced") return `${r.percent}% on repeat orders`;
  return "Every order, with no time limit";
}

export const codeText = (t: Pick<ProductTerms, "codeRequired">) =>
  t.codeRequired ? "Yes: orders earn only when the customer uses your code (Free Consultation customers are matched without it)" : "No: your code or your link both count";

export const payoutText = (plan: Pick<CommissionPlan, "payoutFrequency">) => (plan.payoutFrequency === "monthly" || !plan.payoutFrequency ? "Monthly" : plan.payoutFrequency);

/** "2% above ₹20,000 a financial year" */
export const tdsShort = (tds: { percent: number; threshold: number }) => (tds.percent ? `${tds.percent}% once commission in a financial year passes ${inr(tds.threshold)}` : "None");

const short = (t: Pick<ProductTerms, "feeType">, v: number) => (t.feeType === "flat" ? inr(v) : `${v}%`);

/** One line per plan: "Complete+ 10% per order; Shaker Bottle ₹20 per unit". */
export function planSummary(plan: Pick<CommissionPlan, "products" | "feeType" | "flatFee" | "ownPercent" | "fuylLeadPercent" | "repeat">): string {
  return planProducts(plan)
    .map((t) => `${productName(t.product).replace(/^FUYL /, "")} ${short(t, t.own)} ${t.feeType === "flat" ? "per unit" : "per order"}`)
    .join("; ");
}

type Comparable = Pick<CommissionPlan, "products" | "feeType" | "flatFee" | "ownPercent" | "fuylLeadPercent" | "repeat" | "customerDiscountPercent" | "holdDays" | "minPayout">;

const feeTypeText = (t: Pick<ProductTerms, "feeType">) => (t.feeType === "flat" ? "flat fee" : "% of order value");
const repeatShort = (r: RepeatRule) =>
  r.kind === "first_only" ? "first order only" : r.kind === "none_after" ? `${r.months} month${r.months === 1 ? "" : "s"}` : r.kind === "reduced" ? `${r.percent}% on repeats` : "every order";

/**
 * What differs between a plan and the one it was copied from, one line each:
 * "FUYL Complete+ rate: 10% → 15%". Empty when they match.
 */
export function planChanges(base: Comparable, plan: Comparable): string[] {
  const out: string[] = [];
  const was = planProducts(base);
  const now = planProducts(plan);
  for (const t of now) {
    const name = productName(t.product);
    const b = was.find((x) => x.product === t.product);
    if (!b) {
      out.push(`${name} added: ${short(t, t.own)} ${t.feeType === "flat" ? "per unit" : "per order"}`);
      continue;
    }
    if (b.feeType !== t.feeType) out.push(`${name} fee type: ${feeTypeText(b)} → ${feeTypeText(t)}`);
    if (b.own !== t.own || b.feeType !== t.feeType) out.push(`${name} rate: ${short(b, b.own)} → ${short(t, t.own)}`);
    if (repeatShort(b.repeat) !== repeatShort(t.repeat)) out.push(`${name} repeat orders: ${repeatShort(b.repeat)} → ${repeatShort(t.repeat)}`);
    if (b.codeRequired !== t.codeRequired) out.push(`${name} code required: ${b.codeRequired ? "yes" : "no"} → ${t.codeRequired ? "yes" : "no"}`);
  }
  for (const b of was) if (!now.some((t) => t.product === b.product)) out.push(`${productName(b.product)} removed`);
  if (base.customerDiscountPercent !== plan.customerDiscountPercent) out.push(`Customer discount: ${base.customerDiscountPercent}% → ${plan.customerDiscountPercent}%`);
  if (base.holdDays !== plan.holdDays) out.push(`Buffer: ${base.holdDays} → ${plan.holdDays} days`);
  if (base.minPayout !== plan.minPayout) out.push(`Minimum payout: ${inr(base.minPayout)} → ${inr(plan.minPayout)}`);
  return out;
}
