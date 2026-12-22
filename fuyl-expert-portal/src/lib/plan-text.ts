import type { CommissionPlan, ProductTerms, RepeatRule } from "./domain/types";
import { planProducts } from "./commission";
import { inr } from "./format";
import { productName } from "./products";

/** "10% of the order value" or "₹20 per unit sold". */
export const rateText = (t: Pick<ProductTerms, "feeType">, value: number) => (t.feeType === "flat" ? `${inr(value)} per unit sold` : `${value}% of the order value`);

export function repeatText(r: RepeatRule): string {
  if (r.kind === "first_only") return "One time: the client's first order only";
  if (r.kind === "none_after") return `Repeat orders for ${r.months} month${r.months === 1 ? "" : "s"} after the client's first order`;
  if (r.kind === "reduced") return `${r.percent}% on repeat orders`;
  return "Every order, with no time limit";
}

export const codeText = (t: Pick<ProductTerms, "codeRequired">) =>
  t.codeRequired ? "Yes: your clients' orders earn only when they use your code" : "No: your code or your link both count";

export const payoutText = (plan: Pick<CommissionPlan, "payoutFrequency">) => (plan.payoutFrequency === "monthly" || !plan.payoutFrequency ? "Monthly" : plan.payoutFrequency);

/** "2% above ₹20,000 a financial year" */
export const tdsShort = (tds: { percent: number; threshold: number }) => (tds.percent ? `${tds.percent}% once commission in a financial year passes ${inr(tds.threshold)}` : "None");

const short = (t: Pick<ProductTerms, "feeType">, v: number) => (t.feeType === "flat" ? inr(v) : `${v}%`);

/** One line per plan: "Complete+ 10% own, 8% FUYL leads; Shaker Bottle ₹20 own, ₹15 FUYL leads". */
export function planSummary(plan: Pick<CommissionPlan, "products" | "feeType" | "flatFee" | "ownPercent" | "fuylLeadPercent" | "repeat">): string {
  return planProducts(plan)
    .map((t) => `${productName(t.product).replace(/^FUYL /, "")} ${short(t, t.own)} own, ${short(t, t.fuylLead)} FUYL leads`)
    .join("; ");
}
