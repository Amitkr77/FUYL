import "server-only";
import { STANDARD_PLAN_ID } from "@/lib/products";
import { couponUsage } from "./shopify-orders";
import { connection } from "next/server";
import { commissionStatus } from "@/lib/commission";
import type {
  AdminUser,
  CommissionPlan,
  ConsultationRequest,
  ContentItem,
  Expert,
  ExpertDocument,
  MessageTemplate,
  NotificationRecord,
  Order,
  Payout,
  PayoutBatch,
} from "@/lib/domain/types";
import { GOAL_LABEL } from "@/lib/format";
import { byProfession, flagsFor, recommendations, type ScoreRow } from "@/lib/reports";
import { missing, planTermsPending } from "@/lib/signup";
import { openSlotsForExpert, scheduledSlots } from "@/lib/slots";
import { addDays, istDate } from "@/lib/time";
import { requireAdmin } from "./admin-session";
import { calendarReady, calendarStatus, oauthRedirectUri } from "./calendar";
import { codeSyncRows, shopifyAuto, shopifyConfigured } from "./shopify-discounts";
import { expertFreeAt } from "./consultations";
import { connectDB } from "./db";
import { emailConfigured } from "./messaging";
import {
  AcceptanceModel,
  AgreementModel,
  AuditModel,
  BatchModel,
  ContentModel,
  DocumentModel,
  ExpertModel,
  NotificationModel,
  OrderModel,
  PayoutModel,
  PlanModel,
  PlanVersionModel,
  RecommendationModel,
  RequestModel,
  TemplateModel,
  AdminModel,
  type PayoutDoc,
} from "./models";
import { commissionOf } from "./payouts";
import type { AgreementView, PayoutSummary } from "./queries";
import { plain, plainAll } from "./serialize";
import { getSettings } from "./settings";
import { DEFAULT_TEMPLATES } from "./template-defaults";

/** Every admin read starts here: a signed-in admin, request-time data. */
async function start(role: "admin" | "super_admin" = "admin") {
  const admin = await requireAdmin(role);
  await connection();
  await connectDB();
  return { admin, now: new Date() };
}

const DAY = 86_400_000;
const plansById = async () => new Map(plainAll<CommissionPlan>(await PlanModel.find().sort({ name: 1 }).lean()).map((p) => [p.id, p]));
const latestAgreement = async () => (await AgreementModel.findOne().sort({ publishedAt: -1 }).lean<{ _id: string }>())?._id;

/* -------------------------------- Overview --------------------------------- */

export async function getOverview() {
  const { admin, now } = await start();
  const since = new Date(now.getTime() - 30 * DAY);
  const [applications, waiting, released, content, openBatch, unattributed, failedMsgs, orders30, reqs30, confirmedRecent] = await Promise.all([
    ExpertModel.countDocuments({ status: "under_review" }),
    RequestModel.countDocuments({ status: { $in: ["requested", "reassigned"] }, holdReleasedAt: { $exists: false } }),
    RequestModel.countDocuments({ status: { $in: ["requested", "reassigned"] }, holdReleasedAt: { $exists: true } }),
    ContentModel.countDocuments({ status: { $in: ["submitted", "in_review"] } }),
    BatchModel.findOne({ status: { $in: ["draft", "approved"] } }).lean<{ _id: string; status: string; period: string }>(),
    OrderModel.countDocuments({ placedAt: { $gte: since }, expertId: { $exists: false } }),
    NotificationModel.countDocuments({ status: "failed", createdAt: { $gte: new Date(now.getTime() - DAY) } }),
    OrderModel.find({ placedAt: { $gte: since } }, { expertId: 1, netValue: 1, state: 1 }).lean<{ expertId?: string; netValue: number; state: string }[]>(),
    RequestModel.find({ slotStart: { $gte: since, $lte: now } }, { status: 1, convertedOrderId: 1 }).lean<{ status: string; convertedOrderId?: string }[]>(),
    RequestModel.find({ confirmedAt: { $gte: since } }, { createdAt: 1, confirmedAt: 1 }).lean<{ createdAt: Date; confirmedAt: Date }[]>(),
  ]);
  const kept = orders30.filter((o) => o.state !== "returned");
  const expertNet = kept.filter((o) => o.expertId).reduce((s, o) => s + o.netValue, 0);
  const allNet = kept.reduce((s, o) => s + o.netValue, 0);
  const completed = reqs30.filter((r) => r.status === "completed").length;
  const noShow = reqs30.filter((r) => r.status === "no_show").length;
  const confirmHours = confirmedRecent.length
    ? confirmedRecent.reduce((s, r) => s + (r.confirmedAt.getTime() - r.createdAt.getTime()), 0) / confirmedRecent.length / 3_600_000
    : null;
  return {
    admin,
    todo: { applications, waiting, released, content, openBatch, unattributed, failedMsgs },
    kpis: {
      activeExperts: new Set(kept.filter((o) => o.expertId).map((o) => o.expertId)).size,
      showRate: completed + noShow ? Math.round((completed / (completed + noShow)) * 100) : null,
      leadConversion: completed ? Math.round((reqs30.filter((r) => r.status === "completed" && r.convertedOrderId).length / completed) * 100) : null,
      expertShare: allNet ? Math.round((expertNet / allNet) * 100) : null,
      confirmHours,
      expertNet,
    },
    integrations: {
      calendar: await calendarReady(),
      shopify: shopifyConfigured(),
      whatsapp: process.env.WHATSAPP_PROVIDER === "meta",
      email: emailConfigured(),
      store: Boolean(process.env.STORE_WEBHOOK_SECRET || process.env.SHOPIFY_WEBHOOK_SECRET),
      cron: Boolean(process.env.CRON_SECRET),
    },
  };
}

/* ------------------------------ Experts list ------------------------------- */

export interface ExpertListRow {
  id: string;
  name: string;
  phone: string;
  profession: Expert["profession"];
  professionOther?: string;
  city: string;
  status: Expert["status"];
  rejected?: boolean;
  archived?: boolean;
  plan?: string;
  code?: string;
  submittedAt?: string;
  orders30: number;
  commission30: number;
  leads30: number;
  flags: number;
}

/** applicants: never approved (no code); experts: approved at some point. Archived rows only show under "archived". */
export async function getExperts(filter: { q?: string; status?: string; kind?: "applicants" | "experts" }) {
  const { now } = await start();
  const query: Record<string, unknown> = {};
  const kindQ = filter.kind === "applicants" ? { code: { $exists: false } } : filter.kind === "experts" ? { code: { $exists: true } } : {};
  if (filter.status === "archived") query.archivedAt = { $exists: true };
  else {
    query.archivedAt = { $exists: false };
    if (filter.status && filter.status !== "all") query.status = filter.status;
  }
  Object.assign(query, filter.status === "suspended" || filter.status === "archived" ? kindQ : {});
  if (filter.q?.trim()) {
    const rx = new RegExp(filter.q.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    const digits = filter.q.replace(/\D/g, "");
    query.$or = [{ fullName: rx }, { code: rx }, { city: rx }, ...(digits.length >= 4 ? [{ phone: new RegExp(digits) }] : [])];
  }
  const experts = plainAll<Expert>(await ExpertModel.find(query).sort({ submittedAt: -1, fullName: 1 }).limit(300).lean());
  const ids = experts.map((e) => e.id);
  const since = new Date(now.getTime() - 30 * DAY);
  const [orderDocs, leads, plans] = await Promise.all([
    OrderModel.find({ expertId: { $in: ids }, placedAt: { $gte: since }, state: { $ne: "returned" } }).lean(),
    // A lead counts in the 30 days its call time falls in, the same as on the expert page and in Reports.
    RequestModel.aggregate<{ _id: string; n: number }>([
      { $match: { expertId: { $in: ids }, slotStart: { $gte: since, $lte: now } } },
      { $group: { _id: "$expertId", n: { $sum: 1 } } },
    ]),
    plansById(),
  ]);
  const planOf = new Map(experts.map((e) => [e.id, e.commissionPlanId ? plans.get(e.commissionPlanId) : undefined]));
  const o = new Map<string, { n: number; c: number }>();
  for (const x of plainAll<Order>(orderDocs)) {
    const cur = o.get(x.expertId!) ?? { n: 0, c: 0 };
    o.set(x.expertId!, { n: cur.n + 1, c: cur.c + commissionOf(planOf.get(x.expertId!), x) });
  }
  const l = new Map(leads.map((x) => [x._id, x.n]));
  const counts = await ExpertModel.aggregate<{ _id: string; n: number }>([
    { $match: { archivedAt: { $exists: false } } },
    { $group: { _id: "$status", n: { $sum: 1 } } },
  ]);
  // Suspended and archived counts follow the page: applications or experts.
  const [suspendedN, archivedN] = await Promise.all([
    ExpertModel.countDocuments({ status: "suspended", archivedAt: { $exists: false }, ...kindQ }),
    ExpertModel.countDocuments({ archivedAt: { $exists: true }, ...kindQ }),
  ]);
  const rows: ExpertListRow[] = experts.map((e) => ({
    id: e.id,
    name: e.fullName || "(no name yet)",
    phone: e.phone,
    profession: e.profession,
    professionOther: e.professionOther,
    city: e.city,
    status: e.status,
    rejected: Boolean(e.rejectedAt),
    archived: Boolean(e.archivedAt),
    plan: e.commissionPlanId ? plans.get(e.commissionPlanId)?.name : undefined,
    code: e.code,
    submittedAt: e.submittedAt,
    orders30: o.get(e.id)?.n ?? 0,
    commission30: o.get(e.id)?.c ?? 0,
    leads30: l.get(e.id) ?? 0,
    flags: 0,
  }));
  const byStatus: Record<string, number> = Object.fromEntries(counts.map((c) => [c._id, c.n]));
  return { rows, counts: { ...byStatus, suspended: suspendedN, archived: archivedN } as Record<string, number> };
}

/* ------------------------------ Expert detail ------------------------------ */

export async function getExpertDetail(id: string) {
  const { admin, now } = await start();
  const doc = await ExpertModel.findById(id).select("+payout").lean<Record<string, unknown> & { payout?: PayoutDoc }>();
  if (!doc) return null;
  const { payout: p, ...rest } = doc;
  const expert = plain<Expert>(rest);
  const payout: PayoutSummary | null = p?.method
    ? { method: p.method, upiId: p.upiId, accountName: p.accountName, bankLast4: p.bankLast4, ifsc: p.ifsc, panLast4: p.panLast4, gstin: p.gstin, billingAddress: p.billingAddress }
    : null;
  const since = new Date(now.getTime() - 30 * DAY);
  const [documents, acceptances, plans, latest, orders, leads, content, payouts] = await Promise.all([
    DocumentModel.find({ expertId: id }).sort({ uploadedAt: 1 }).lean(),
    AcceptanceModel.find({ expertId: id }).sort({ acceptedAt: -1 }).lean(),
    plansById(),
    latestAgreement(),
    OrderModel.find({ expertId: id, placedAt: { $gte: since } }).lean(),
    RequestModel.find({ expertId: id, slotStart: { $gte: since, $lte: now } }).lean(),
    ContentModel.countDocuments({ expertId: id, status: { $in: ["approved", "published"] } }),
    PayoutModel.find({ expertId: id }).sort({ period: -1 }).limit(12).lean(),
  ]);
  const plan = expert.commissionPlanId ? plans.get(expert.commissionPlanId) : undefined;
  const o = plainAll<Order>(orders);
  const r = plainAll<ConsultationRequest>(leads);
  const completed = r.filter((x) => x.status === "completed");
  const signup = missing({
    expert,
    // Applicants not on a plan of their own are checked against the standard one.
    plan: plan ?? plans.get(STANDARD_PLAN_ID),
    documents: plainAll<ExpertDocument>(documents),
    payoutMethod: payout?.method,
    agreementVersion: latest ?? "",
  });
  return {
    admin,
    expert,
    payout,
    plan,
    plans: [...plans.values()],
    latestAgreement: latest,
    /** FUYL's text of the version the expert reworded, to compare with theirs. */
    agreementBase: expert.agreementText
      ? ((await AgreementModel.findById(expert.agreementText.basedOn, { body: 1 }).lean<{ body?: string }>())?.body ?? "")
      : undefined,
    signup,
    termsPending: planTermsPending(expert, plan),
    codeSync: await codeSyncRows(id),
    shopify: await shopifyAuto(),
    documents: plainAll<ExpertDocument & { fileId?: string; storage?: unknown }>(documents).map((d) => {
      delete d.fileId;
      delete d.storage;
      return d as ExpertDocument;
    }),
    acceptances: plainAll<{
      id: string;
      version: string;
      name: string;
      acceptedAt: string;
      ip?: string;
      userAgent?: string;
      clauses: string[];
      planId?: string;
      planVersion?: number;
      comments?: { clauseId: string; label: string; text: string }[];
      note?: string;
    }>(acceptances),
    stats: {
      orders: o.filter((x) => x.state !== "returned").length,
      revenue: o.filter((x) => x.state !== "returned").reduce((s, x) => s + x.netValue, 0),
      commission: o.filter((x) => x.state !== "returned").reduce((s, x) => s + commissionOf(plan, x), 0),
      assigned: r.length,
      completed: completed.length,
      noShow: r.filter((x) => x.status === "no_show").length,
      converted: completed.filter((x) => x.convertedOrderId).length,
      content,
    },
    payouts: plainAll<Payout>(payouts),
    today: istDate(now),
  };
}

/* -------------------------------- Queue ------------------------------------ */

export interface QueueRow extends ConsultationRequest {
  expertName?: string;
  /** Set when the assigned expert is paused or suspended, so the call needs another expert. */
  expertUnavailable?: "paused" | "suspended";
  waitingMinutes: number;
  holdState: "held" | "released" | "n/a";
  candidates: { id: string; name: string; free: boolean; languageMatch: boolean; goalMatch: number }[];
}

export async function getQueue(view: "open" | "upcoming" | "closed") {
  const { now } = await start();
  const filter =
    view === "open"
      ? { status: { $in: ["requested", "reassigned", "rescheduled"] } }
      : view === "upcoming"
        ? { status: "confirmed" }
        : { status: { $in: ["completed", "no_show", "cancelled"] }, slotStart: { $gte: new Date(now.getTime() - 14 * DAY) } };
  const requests = plainAll<ConsultationRequest>(
    await RequestModel.find(filter)
      .sort(view === "closed" ? { slotStart: -1 } : { slotStart: 1 })
      .limit(200)
      .lean(),
  );
  const experts = plainAll<Expert>(await ExpertModel.find({ status: "active", consultationsOptIn: true }).lean());
  const names = new Map(
    (await ExpertModel.find({ _id: { $in: requests.map((r) => r.expertId).filter(Boolean) } }, { fullName: 1, status: 1 }).lean<{ _id: string; fullName: string; status: string }[]>()).map((e) => [
      e._id,
      e,
    ]),
  );
  const rows: QueueRow[] = [];
  for (const r of requests) {
    const candidates: QueueRow["candidates"] = [];
    if (view !== "closed") {
      for (const e of experts) {
        const goals = r.visitor.goals.map((g) => GOAL_LABEL[g].toLowerCase());
        const specs = e.specialisations.map((s) => s.toLowerCase());
        candidates.push({
          id: e.id,
          name: e.fullName,
          free: await expertFreeAt(e, r.slotStart, r.id),
          languageMatch: e.languages.some((l) => l.toLowerCase() === r.visitor.language.toLowerCase()),
          goalMatch: goals.filter((g) => specs.some((s) => s.includes(g.split(" ")[0]))).length,
        });
      }
      candidates.sort((a, b) => Number(b.free) - Number(a.free) || Number(b.languageMatch) - Number(a.languageMatch) || b.goalMatch - a.goalMatch);
    }
    rows.push({
      ...r,
      expertName: r.expertId ? names.get(r.expertId)?.fullName : undefined,
      expertUnavailable: (() => {
        const st = r.expertId ? names.get(r.expertId)?.status : undefined;
        return view !== "closed" && (st === "paused" || st === "suspended") ? st : undefined;
      })(),
      waitingMinutes: Math.round((now.getTime() - Date.parse(r.createdAt)) / 60_000),
      holdState: !["requested", "reassigned"].includes(r.status) ? "n/a" : r.holdReleasedAt ? "released" : "held",
      candidates,
    });
  }
  const counts = {
    open: await RequestModel.countDocuments({ status: { $in: ["requested", "reassigned", "rescheduled"] } }),
    upcoming: await RequestModel.countDocuments({ status: "confirmed" }),
  };
  return { rows, counts, calendar: await calendarReady(), now: now.toISOString() };
}

/* -------------------------------- Content ---------------------------------- */

export async function getContentQueue(status: string) {
  await start();
  const statuses = status === "open" ? ["submitted", "in_review"] : [status];
  const items = plainAll<ContentItem & { file?: { fileId?: string; storage?: unknown } }>(await ContentModel.find({ status: { $in: statuses } }).sort({ submittedAt: -1 }).limit(200).lean());
  const names = new Map(
    (await ExpertModel.find({ _id: { $in: items.map((i) => i.expertId) } }, { fullName: 1, profession: 1 }).lean<{ _id: string; fullName: string; profession: string }[]>()).map((e) => [
      e._id,
      e,
    ]),
  );
  const counts = Object.fromEntries((await ContentModel.aggregate<{ _id: string; n: number }>([{ $group: { _id: "$status", n: { $sum: 1 } } }])).map((c) => [c._id, c.n]));
  return {
    items: items.map((i) => {
      if (i.file) {
        delete i.file.fileId;
        delete i.file.storage;
      }
      return { ...i, expertName: names.get(i.expertId)?.fullName ?? "Unknown", profession: names.get(i.expertId)?.profession };
    }),
    counts: counts as Record<string, number>,
  };
}

/* --------------------------------- Plans ----------------------------------- */

export async function getPlans() {
  const { admin } = await start();
  const plans = [...(await plansById()).values()];
  const assigned = new Map(
    (await ExpertModel.aggregate<{ _id: string; n: number }>([{ $match: { commissionPlanId: { $exists: true } } }, { $group: { _id: "$commissionPlanId", n: { $sum: 1 } } }])).map((a) => [
      a._id,
      a.n,
    ]),
  );
  const history = plainAll<{ id: string; planId: string; version: number; plan: CommissionPlan; changedBy: string; changedAt: string }>(
    await PlanVersionModel.find().sort({ changedAt: -1 }).limit(50).lean(),
  );
  const s = await getSettings();
  const owners = new Map(
    (await ExpertModel.find({ _id: { $in: plans.map((p) => p.customFor).filter(Boolean) } }, { fullName: 1 }).lean<{ _id: string; fullName: string }[]>()).map((e) => [e._id, e.fullName]),
  );
  return {
    admin,
    plans: plans.map((p) => ({ ...p, experts: assigned.get(p.id) ?? 0, ownerName: p.customFor ? owners.get(p.customFor) : undefined })),
    history,
    tds: { percent: s.tdsPercent, threshold: s.tdsThreshold },
  };
}

/* ------------------------------- Agreements -------------------------------- */

export async function getAgreements() {
  const { admin } = await start();
  const versions = plainAll<{ id: string; title: string; body: string; clauses: AgreementView["clauses"]; publishedAt: string }>(
    await AgreementModel.find().sort({ publishedAt: -1 }).lean(),
  );
  const experts = plainAll<Expert>(
    await ExpertModel.find({ status: { $in: ["active", "paused", "under_review", "changes_requested"] }, archivedAt: { $exists: false } }, { fullName: 1, status: 1, agreementVersion: 1, agreementAcceptedAt: 1, profession: 1 })
      .sort({ fullName: 1 })
      .lean(),
  );
  const counts = new Map<string, number>();
  for (const e of experts) if (e.agreementVersion) counts.set(e.agreementVersion, (counts.get(e.agreementVersion) ?? 0) + 1);
  return { admin, versions: versions.map((v) => ({ ...v, accepted: counts.get(v.id) ?? 0 })), experts, latest: versions[0]?.id };
}

/* --------------------------------- Orders ---------------------------------- */

export interface AdminOrderRow extends Omit<Order, "expertId" | "commission"> {
  expertId?: string;
  expertName?: string;
  commission: number;
  status: string;
}

export async function getOrders(f: { expert?: string; rule?: string; days?: string; q?: string }) {
  const { now } = await start();
  const days = Math.min(365, Math.max(1, Number(f.days) || 30));
  const query: Record<string, unknown> = { placedAt: { $gte: new Date(now.getTime() - days * DAY) } };
  if (f.expert === "none") query.expertId = { $exists: false };
  else if (f.expert) query.expertId = f.expert;
  if (f.rule) query.rule = f.rule;
  if (f.q?.trim()) query.storeOrderId = new RegExp(f.q.trim().replace(/[^\w-]/g, ""), "i");
  const orders = plainAll<Order>(await OrderModel.find(query).sort({ placedAt: -1 }).limit(500).lean());
  const plans = await plansById();
  const experts = plainAll<Expert>(await ExpertModel.find({ code: { $exists: true } }, { fullName: 1, commissionPlanId: 1, code: 1, status: 1 }).sort({ fullName: 1 }).lean());
  const byId = new Map(experts.map((e) => [e.id, e]));
  const rows: AdminOrderRow[] = orders.map((o) => {
    const e = o.expertId ? byId.get(o.expertId) : undefined;
    const plan = e?.commissionPlanId ? plans.get(e.commissionPlanId) : undefined;
    return {
      ...o,
      expertName: e?.fullName,
      commission: o.expertId ? commissionOf(plan, o) : 0,
      status: !o.expertId ? "unattributed" : plan ? commissionStatus(plan, o, now) : "pending",
    };
  });
  const totals = {
    orders: rows.length,
    net: rows.filter((r) => r.state !== "returned").reduce((s, r) => s + r.netValue, 0),
    commission: rows.filter((r) => r.state !== "returned").reduce((s, r) => s + r.commission, 0),
    unattributed: rows.filter((r) => !r.expertId).length,
  };
  // Orders can only be moved to experts the store would credit: active or paused.
  const assignable = experts.filter((e) => e.status === "active" || e.status === "paused");
  return { rows, totals, experts: experts.map((e) => ({ id: e.id, name: e.fullName, code: e.code })), assignable: assignable.map((e) => ({ id: e.id, name: e.fullName, code: e.code })), days };
}

/* --------------------------------- Payouts --------------------------------- */

export async function getBatches() {
  const { admin } = await start();
  const batches = plainAll<PayoutBatch>(await BatchModel.find().sort({ createdAt: -1 }).limit(24).lean());
  const s = await getSettings();
  return { admin, batches, payoutDay: s.payoutDay };
}

export async function getBatch(id: string) {
  const { admin } = await start();
  const b = await BatchModel.findById(id).lean();
  if (!b) return null;
  const payouts = plainAll<Payout>(await PayoutModel.find({ batchId: id }).sort({ expertName: 1 }).lean());
  const codes = new Map(
    (await ExpertModel.find({ _id: { $in: payouts.map((p) => p.expertId) } }, { code: 1 }).lean<{ _id: string; code?: string }[]>()).map((e) => [e._id, e.code]),
  );
  return { admin, batch: plain<PayoutBatch>(b), payouts: payouts.map((p) => ({ ...p, code: codes.get(p.expertId) })) };
}

/** Bank details for the payment file. Decrypted only here, for super admins exporting an approved batch. */
export async function batchBankRows(id: string) {
  await start("super_admin");
  const payouts = plainAll<Payout & { payTo?: PayoutDoc }>(await PayoutModel.find({ batchId: id, status: "approved" }).select("+payTo").lean());
  const experts = await ExpertModel.find({ _id: { $in: payouts.map((p) => p.expertId) } })
    .select("+payout")
    .lean<{ _id: string; fullName: string; code?: string; payout?: PayoutDoc }[]>();
  return { payouts, experts: new Map(experts.map((e) => [e._id, e])) };
}

/* -------------------------------- Templates -------------------------------- */

export async function getTemplates() {
  await start();
  const saved = new Map(plainAll<MessageTemplate>(await TemplateModel.find().lean()).map((t) => [t.id, t]));
  return DEFAULT_TEMPLATES.map((d) => ({ ...d, ...(saved.get(d.id) ?? {}), customised: saved.has(d.id), defaultBody: d.body, defaultSubject: d.subject }));
}

export async function getMessages(status?: string) {
  await start();
  const q = status && status !== "all" ? { status } : {};
  return plainAll<NotificationRecord & { vars?: unknown }>(await NotificationModel.find(q).sort({ createdAt: -1 }).limit(200).lean()).map((n) => {
    delete n.vars;
    return n;
  });
}

/* --------------------------------- Reports --------------------------------- */

export async function getReports() {
  const { now } = await start();
  const since = new Date(now.getTime() - 30 * DAY);
  const latest = await latestAgreement();
  const experts = plainAll<Expert>(await ExpertModel.find({ status: { $in: ["active", "paused"] } }).lean());
  const plans = await plansById();
  const [orders, requests, recs, content] = await Promise.all([
    OrderModel.find({ expertId: { $exists: true }, placedAt: { $gte: since } }).lean(),
    RequestModel.find({ slotStart: { $gte: since, $lte: now } }).lean(),
    RecommendationModel.find({ sentAt: { $gte: since } }).lean(),
    ContentModel.aggregate<{ _id: string; n: number }>([{ $match: { status: { $in: ["approved", "published"] } } }, { $group: { _id: "$expertId", n: { $sum: 1 } } }]),
  ]);
  const o = plainAll<Order>(orders).filter((x) => x.state !== "returned");
  const r = plainAll<ConsultationRequest>(requests);
  const contentBy = new Map(content.map((c) => [c._id, c.n]));
  const today = istDate(now);

  const rows: ScoreRow[] = experts.map((e) => {
    const mine = r.filter((x) => x.expertId === e.id);
    const done = mine.filter((x) => x.status === "completed");
    const confirmedOnes = mine.filter((x) => x.confirmedAt);
    const plan = e.commissionPlanId ? plans.get(e.commissionPlanId) : undefined;
    const theirOrders = o.filter((x) => x.expertId === e.id);
    let open = 0;
    if (e.consultationsOptIn) for (let d = 0; d < 7; d++) open += openSlotsForExpert(e.availability, addDays(today, d), mine, now).length;
    return {
      id: e.id,
      name: e.fullName,
      profession: e.profession,
      status: e.status,
      consultationsOptIn: e.consultationsOptIn,
      assigned: mine.length,
      confirmed: confirmedOnes.length + done.length,
      completed: done.length,
      noShow: mine.filter((x) => x.status === "no_show").length,
      recommended: done.filter((x) => x.recommendedAt).length,
      converted: done.filter((x) => x.convertedOrderId).length,
      orders: theirOrders.length,
      revenue: theirOrders.reduce((s, x) => s + x.netValue, 0),
      commission: theirOrders.reduce((s, x) => s + commissionOf(plan, x), 0),
      avgConfirmHours: confirmedOnes.length
        ? Math.round((confirmedOnes.reduce((s, x) => s + (Date.parse(x.confirmedAt!) - Date.parse(x.createdAt)), 0) / confirmedOnes.length / 3_600_000) * 10) / 10
        : null,
      openSlotsNext7: open,
      agreementCurrent: !latest || e.agreementVersion === latest,
      contentApproved: contentBy.get(e.id) ?? 0,
    };
  });

  const consulting = experts.filter((e) => e.consultationsOptIn && e.status === "active");
  const supplyHours: number[] = [];
  for (const e of consulting)
    for (let d = 0; d < 14; d++) for (const t of scheduledSlots(e.availability, addDays(today, d))) supplyHours.push(Number(t.slice(0, 2)));
  const recsByLead = plainAll<{ id: string; expertId: string; phone: string; sentAt: string; status: string }>(recs);
  const followUps = r
    .filter((x) => x.status === "completed" && x.recommendedAt)
    .map((x) => ({ delayHours: (Date.parse(x.recommendedAt!) - Date.parse(x.slotStart)) / 3_600_000, converted: Boolean(x.convertedOrderId) }));

  return {
    rows: rows.map((x) => ({ ...x, flags: flagsFor(x) })).sort((a, b) => b.revenue - a.revenue),
    professions: byProfession(rows),
    recommendations: recommendations(rows, {
      requests: r.map((x) => ({ hour: Number(new Date(x.slotStart).toLocaleString("en-GB", { hour: "2-digit", hour12: false, timeZone: "Asia/Kolkata" })), language: x.visitor.language })),
      supplyHours,
      expertLanguages: consulting.flatMap((e) => e.languages),
      followUps,
    }),
    recommendationsSent: recsByLead.length,
  };
}

/* ---------------------------- Audit, team, settings ------------------------ */

export async function getAudit(f: { action?: string; object?: string; actor?: string; page?: string }) {
  await start();
  const q: Record<string, unknown> = {};
  if (f.action) q.action = new RegExp(`^${f.action.replace(/[^\w.]/g, "")}`);
  if (f.object) q.object = f.object.trim();
  if (f.actor) q.actor = f.actor.trim();
  const page = Math.max(1, Number(f.page) || 1);
  const rows = plainAll<{ id: string; actor: string; action: string; object: string; before?: unknown; after?: unknown; ip?: string; at: string }>(
    await AuditModel.find(q)
      .sort({ at: -1 })
      .skip((page - 1) * 100)
      .limit(101)
      .lean(),
  );
  const ids = [...new Set(rows.map((r) => r.actor))];
  const [admins, experts] = await Promise.all([
    AdminModel.find({ _id: { $in: ids } }, { name: 1 }).lean<{ _id: string; name: string }[]>(),
    ExpertModel.find({ _id: { $in: ids } }, { fullName: 1 }).lean<{ _id: string; fullName: string }[]>(),
  ]);
  const who = new Map<string, string>([...admins.map((a) => [a._id, `${a.name} (admin)`] as const), ...experts.map((e) => [e._id, e.fullName || e._id] as const)]);
  return { rows: rows.slice(0, 100).map((r) => ({ ...r, actorName: who.get(r.actor) ?? r.actor })), page, more: rows.length > 100 };
}

export async function getTeam() {
  const { admin } = await start("super_admin");
  return { admin, team: plainAll<AdminUser>(await AdminModel.find().sort({ name: 1 }).lean()) };
}

export async function getSettingsPage() {
  const { admin } = await start("super_admin");
  return { admin, settings: await getSettings(), google: await calendarStatus(), redirectUri: oauthRedirectUri() };
}

export async function getAdminStatement(payoutId: string) {
  await start();
  const { getStatement } = await import("./payouts");
  return getStatement(payoutId);
}

/* ------------------------------ Coupon usage ------------------------------ */

/** Each expert code and the Shopify orders that used it (live from Shopify). */
export async function getCouponUsage() {
  const { admin } = await start();
  const [usage, lastSync] = await Promise.all([
    couponUsage(),
    AuditModel.findOne({ action: "shopify.orders_synced" }).sort({ at: -1 }).lean<{ at: Date; actor: string; after?: Record<string, unknown> }>(),
  ]);
  return { admin, ...usage, lastSync: lastSync ? { at: lastSync.at.toISOString(), actor: lastSync.actor, result: lastSync.after } : null };
}

/** What would stop, or needs a choice before, deleting this archived profile. */
export async function deleteInfo(id: string) {
  await start();
  const { bookingCounts } = await import("./consultations");
  const [orders, payouts, calls] = await Promise.all([OrderModel.countDocuments({ expertId: id }), PayoutModel.countDocuments({ expertId: id }), bookingCounts(id)]);
  return { orders, payouts, ...calls };
}
