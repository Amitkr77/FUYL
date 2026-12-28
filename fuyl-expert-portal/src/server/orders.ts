import "server-only";
import { attribute, type Lead, type PriorOrder } from "@/lib/attribution";
import { orderCommission } from "@/lib/commission";
import type { CommissionPlan, OrderLine, OrderSource } from "@/lib/domain/types";
import { toE164 } from "@/lib/phone";
import { PRODUCT } from "@/lib/products";
import { audit } from "./audit";
import { customerHash, newId } from "./crypto";
import { connectDB } from "./db";
import { ExpertModel, OrderModel, PlanModel, RecommendationModel, RequestModel, type PayoutDoc } from "./models";
import { plain } from "./serialize";
import { loadSettings } from "./settings";

/**
 * Orders come from the store (webhooks), normalised to these events. The
 * store keeps checkout; the portal owns attribution and commission.
 */
export type StoreOrderEvent =
  | {
      kind: "placed";
      storeOrderId: string;
      at: Date;
      customer: { firstName: string; city: string; phone?: string; email?: string; address?: string };
      product: string;
      units: number;
      /** What the customer paid for the products: after discount, excluding GST and shipping. */
      netValue: number;
      /** The products' price before any discount (the base for % commission). */
      grossValue?: number;
      /** Per product, when the store sent line items. */
      lines?: Pick<OrderLine, "product" | "title" | "units" | "netValue" | "grossValue">[];
      code?: string;
      ref?: string;
    }
  | { kind: "delivered"; storeOrderId: string; at: Date }
  /** `refundedValue`: for a refund, the goods value refunded (same basis as netValue); absent for a full cancel or return. */
  | { kind: "returned"; storeOrderId: string; at: Date; refundedValue?: number };

export type IngestResult = {
  status: "created" | "updated" | "duplicate" | "unknown_order" | "partial_refund";
  orderId?: string;
  rule?: string;
  expertId?: string;
};

const hashesOf = (c: { phone?: string; email?: string; address?: string }) =>
  [c.phone ? customerHash("phone", c.phone) : "", c.email ? customerHash("email", c.email) : "", c.address ? customerHash("address", c.address) : ""].filter(Boolean);

export async function ingestOrderEvent(ev: StoreOrderEvent, actor = "store"): Promise<IngestResult> {
  await connectDB();
  const existing = await OrderModel.findOne({ storeOrderId: ev.storeOrderId }).lean<{ _id: string; state: string; paidOutIn?: string; netValue?: number }>();

  if (ev.kind === "delivered") {
    if (!existing) return { status: "unknown_order" };
    if (existing.state !== "placed") return { status: "duplicate", orderId: existing._id };
    await OrderModel.updateOne({ _id: existing._id }, { $set: { state: "delivered", deliveredAt: ev.at } });
    return { status: "updated", orderId: existing._id };
  }
  if (ev.kind === "returned") {
    if (!existing) return { status: "unknown_order" };
    if (existing.state === "returned") return { status: "duplicate", orderId: existing._id };
    // A partial refund (one item of several, or a goodwill amount) leaves the commission in place; FUYL can
    // reverse the order by hand if needed. Only a refund of (nearly) the whole order value reverses it.
    if (ev.refundedValue !== undefined && ev.refundedValue < (existing.netValue ?? 0) - 1) {
      await audit({ actor, action: "order.partial_refund", object: existing._id, after: { refundedValue: Math.round(ev.refundedValue), netValue: existing.netValue } });
      return { status: "partial_refund", orderId: existing._id };
    }
    // A paid order keeps paidOutIn; the next payout deducts it (clawback).
    await OrderModel.updateOne({ _id: existing._id }, { $set: { state: "returned", returnedAt: ev.at } });
    await audit({ actor, action: existing.paidOutIn ? "order.reversed_after_payout" : "order.reversed", object: existing._id });
    return { status: "updated", orderId: existing._id };
  }
  if (existing) return { status: "duplicate", orderId: existing._id };

  const settings = await loadSettings();
  const hashes = hashesOf(ev.customer);
  const code = ev.code?.trim().toUpperCase() || undefined;
  const ref = ev.ref?.trim().toLowerCase() || undefined;

  const live = { status: { $in: ["active", "paused"] } };
  const [byCode, byRef] = await Promise.all([
    code ? ExpertModel.findOne({ ...live, $or: [{ code }, { extraCodes: code }] }, { _id: 1 }).lean<{ _id: string }>() : null,
    ref ? ExpertModel.findOne({ ...live, refSlug: ref }, { _id: 1 }).lean<{ _id: string }>() : null,
  ]);

  const since = new Date(ev.at.getTime() - settings.attributionDays * 86_400_000);
  const leadDocs = hashes.length
    ? await RequestModel.find({ status: "completed", expertId: { $exists: true }, slotStart: { $gte: since, $lte: ev.at } })
        .select({ expertId: 1, slotStart: 1, "visitor.phone": 1, "visitor.email": 1 })
        .lean<{ _id: string; expertId: string; slotStart: Date; visitor: { phone: string; email: string } }[]>()
    : [];
  const leads: Lead[] = leadDocs.map((r) => ({ id: r._id, expertId: r.expertId, at: r.slotStart, hashes: hashesOf(r.visitor) }));
  const priorDocs = hashes.length
    ? await OrderModel.find({ customerHashes: { $in: hashes }, expertId: { $exists: true, $ne: null } })
        .select({ expertId: 1, source: 1, placedAt: 1 })
        .lean<{ expertId: string; source: OrderSource; placedAt: Date }[]>()
    : [];
  const priorOrders: PriorOrder[] = priorDocs.map((o) => ({ expertId: o.expertId, source: o.source, placedAt: o.placedAt }));

  // The candidates' own phone, email and billing address, to block self-orders.
  const candidates = new Set([byCode?._id, byRef?._id, ...leads.map((l) => l.expertId), ...priorOrders.map((o) => o.expertId)].filter(Boolean) as string[]);
  const own = new Map<string, string[]>();
  for (const e of await ExpertModel.find({ _id: { $in: [...candidates] } })
    .select("+payout")
    .lean<{ _id: string; phone: string; email?: string; payout?: PayoutDoc }[]>()) {
    own.set(e._id, hashesOf({ phone: e.phone, email: e.email, address: e.payout?.billingAddress }));
  }

  const a = attribute(
    { code, ref, customerHashes: hashes, placedAt: ev.at },
    {
      expertByCode: (c) => (c === code ? byCode?._id : undefined),
      expertByRef: (r) => (r === ref ? byRef?._id : undefined),
      isSelf: (id, h) => (own.get(id) ?? []).some((x) => h.includes(x)),
      leads,
      priorOrders,
      attributionDays: settings.attributionDays,
    },
  );

  const id = newId("ord");
  const doc: Record<string, unknown> & { netValue: number; commission?: number } = {
    _id: id,
    storeOrderId: ev.storeOrderId,
    customerFirstName: ev.customer.firstName.slice(0, 40),
    customerCity: ev.customer.city.slice(0, 60),
    customerHashes: hashes,
    product: ev.product || PRODUCT,
    units: ev.units,
    netValue: Math.round(ev.netValue),
    ...(ev.grossValue !== undefined ? { grossValue: Math.round(ev.grossValue) } : {}),
    isRepeat: a.isRepeat,
    placedAt: ev.at,
    state: "placed",
    rule: a.rule,
    code,
    ref,
  };
  if (a.expertId && a.source) {
    const expert = await ExpertModel.findById(a.expertId, { commissionPlanId: 1 }).lean<{ commissionPlanId?: string }>();
    const planDoc = expert?.commissionPlanId ? await PlanModel.findById(expert.commissionPlanId).lean() : null;
    const plan = planDoc ? plain<CommissionPlan>(planDoc) : null;
    doc.expertId = a.expertId;
    doc.source = a.source;
    if (plan) {
      const c = orderCommission(
        plan,
        { source: a.source, isRepeat: a.isRepeat, netValue: doc.netValue, grossValue: doc.grossValue as number | undefined, placedAt: ev.at.toISOString(), codeUsed: a.rule === "code", lines: ev.lines, product: doc.product as string, units: ev.units },
        a.firstOrderAt,
      );
      doc.commission = c.total;
      doc.lines = c.lines;
      doc.planId = plan.id;
      doc.planVersion = plan.version ?? 1;
    }
  }
  await OrderModel.create(doc);

  if (a.expertId) {
    if (a.leadId) await RequestModel.updateOne({ _id: a.leadId, convertedOrderId: { $exists: false } }, { $set: { convertedOrderId: id } });
    const phone = ev.customer.phone ? toE164(ev.customer.phone) : null;
    if (phone) await RecommendationModel.updateMany({ expertId: a.expertId, phone, status: { $ne: "ordered" } }, { $set: { status: "ordered", orderId: id } });
  }
  await audit({ actor, action: "order.attributed", object: id, after: { storeOrderId: ev.storeOrderId, expertId: a.expertId, rule: a.rule, commission: doc.commission } });
  return { status: "created", orderId: id, rule: a.rule, expertId: a.expertId };
}
