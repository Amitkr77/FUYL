/**
 * Who gets credit for an order (spec "Attribution rules").
 *
 *   1. The expert whose code was used at checkout.
 *   2. Otherwise the expert whose link was clicked last (the store sends `ref`).
 *   3. Otherwise an expert who completed a Free Consultation with this customer
 *      in the attribution window (matched on phone or email): a FUYL-sourced order.
 *   4. Otherwise the expert who was credited for this customer's earlier orders
 *      (repeat orders, paid per the plan's repeat rule).
 *   An expert's own order is never credited (matched on phone, email, address).
 *
 * Pure: the caller loads codes, links, leads and earlier orders.
 */
import type { AttributionRule, OrderSource } from "./domain/types";

const DAY = 86_400_000;

export interface Lead {
  id: string;
  expertId: string;
  /** When the consultation took place. */
  at: Date;
  hashes: string[];
}

export interface PriorOrder {
  expertId: string;
  source: OrderSource;
  placedAt: Date;
}

export interface AttributionInput {
  code?: string;
  ref?: string;
  /** Hashed customer phone, email and address. */
  customerHashes: string[];
  placedAt: Date;
}

export interface AttributionContext {
  expertByCode: (code: string) => string | undefined;
  expertByRef: (ref: string) => string | undefined;
  /** True when these hashes belong to the expert themself. */
  isSelf: (expertId: string, hashes: string[]) => boolean;
  /** Completed consultations whose visitor matches this customer. */
  leads: Lead[];
  /** This customer's earlier attributed orders. */
  priorOrders: PriorOrder[];
  attributionDays: number;
}

export interface Attribution {
  expertId?: string;
  source?: OrderSource;
  rule: AttributionRule;
  isRepeat: boolean;
  /** The customer's first order credited to this expert, for "none after N months". */
  firstOrderAt?: Date;
  /** The consultation this order converts, if any. */
  leadId?: string;
}

const overlaps = (a: string[], b: string[]) => a.some((h) => h && b.includes(h));

export function attribute(order: AttributionInput, ctx: AttributionContext): Attribution {
  const t = order.placedAt.getTime();
  const windowLeads = ctx.leads
    .filter((l) => l.at.getTime() <= t && t - l.at.getTime() <= ctx.attributionDays * DAY && overlaps(l.hashes, order.customerHashes))
    .sort((a, b) => b.at.getTime() - a.at.getTime());
  const prior = ctx.priorOrders.filter((o) => o.placedAt.getTime() < t).sort((a, b) => a.placedAt.getTime() - b.placedAt.getTime());

  let pick: { expertId: string; source: OrderSource; rule: AttributionRule } | undefined;
  const byCode = order.code ? ctx.expertByCode(order.code.trim().toUpperCase()) : undefined;
  const byRef = order.ref ? ctx.expertByRef(order.ref.trim().toLowerCase()) : undefined;
  if (byCode) pick = { expertId: byCode, source: "code", rule: "code" };
  else if (byRef) pick = { expertId: byRef, source: "link", rule: "link" };
  else if (windowLeads[0]) pick = { expertId: windowLeads[0].expertId, source: "fuyl_lead", rule: "consultation_lead" };
  else if (prior[0]) pick = { expertId: prior[0].expertId, source: prior[0].source, rule: "repeat" };

  if (!pick) return { rule: "none", isRepeat: false };
  if (ctx.isSelf(pick.expertId, order.customerHashes)) return { rule: "self_order_blocked", isRepeat: false };

  const mine = prior.filter((o) => o.expertId === pick.expertId);
  return {
    ...pick,
    isRepeat: mine.length > 0,
    firstOrderAt: mine[0]?.placedAt,
    leadId: windowLeads.find((l) => l.expertId === pick.expertId)?.id,
  };
}
