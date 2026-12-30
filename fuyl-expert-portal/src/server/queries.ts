import "server-only";
import { connection } from "next/server";
import { commissionFor, commissionStatus } from "@/lib/commission";
import { inr } from "@/lib/format";
import { STANDARD_PLAN_ID } from "@/lib/products";
import { planTermsPending } from "@/lib/signup";
import { financialYear, tdsFor } from "@/lib/tds";
import type {
  ActiveExpert,
  CommissionPlan,
  CommissionStatus,
  ConsultationRequest,
  ContentItem,
  Expert,
  ExpertDocument,
  IsoDate,
  Order,
  Payout,
  Profession,
  Recommendation,
  Weekday,
} from "@/lib/domain/types";
import { pooledSlots, slotBoard, slotsInWindows } from "@/lib/slots";
import { addDays, istDate, istInstant, weekdayOf } from "@/lib/time";
import { connectDB } from "./db";
import { devVerifyLink } from "./email-verify";
import { shareLink } from "./env";
import {
  AcceptanceModel,
  AgreementModel,
  ContentModel,
  DocumentModel,
  ExpertModel,
  OrderModel,
  PayoutModel,
  PlanModel,
  RecommendationModel,
  RequestModel,
  type PayoutDoc,
} from "./models";
import { plain, plainAll } from "./serialize";
import { requireActiveExpert, requireExpert } from "./session";
import { getSettings } from "./settings";
import { expertFeedback } from "./feedback";

/** Experts never get a booking's rating row by row, so a rating can't be traced to a customer. */
const NO_FEEDBACK = { feedback: 0 } as const;

export interface OrderRow extends Order {
  commission: number;
  status: CommissionStatus;
}

export async function planById(id: string): Promise<CommissionPlan> {
  const p = await PlanModel.findById(id).lean();
  if (!p) throw new Error(`Commission plan ${id} not found`);
  return plain<CommissionPlan>(p);
}

/** FUYL's standard commercials: what every new expert starts from, before proposing their own. */
export async function standardPlan(): Promise<CommissionPlan | null> {
  await connectDB();
  const p = await PlanModel.findById(STANDARD_PLAN_ID).lean();
  return p ? plain<CommissionPlan>(p) : null;
}

async function rows(e: ActiveExpert, plan: CommissionPlan, now: Date, filter: Record<string, unknown> = {}): Promise<OrderRow[]> {
  const orders = plainAll<Order>(await OrderModel.find({ expertId: e.id, ...filter }).sort({ placedAt: -1 }).lean());
  // Commission is frozen on the order at attribution; older orders fall back to the current plan.
  return orders.map((o) => ({ ...o, commission: o.commission ?? commissionFor(plan, o), status: commissionStatus(plan, o, now) }));
}

const sum = (xs: OrderRow[]) => xs.reduce((s, o) => s + o.commission, 0);

/** The expert's paid and in-progress payouts so far this financial year. */
async function fyTotals(expertId: string, now: Date) {
  const r = await PayoutModel.aggregate<{ gross: number; tds: number }>([
    { $match: { expertId, financialYear: financialYear(now), status: { $ne: "failed" } } },
    { $group: { _id: null, gross: { $sum: "$gross" }, tds: { $sum: "$tds" } } },
  ]);
  return { gross: r[0]?.gross ?? 0, tds: r[0]?.tds ?? 0 };
}

/** The expert's referral link on the store (STORE_URL), the same one FUYL's messages send. */

export async function getMe(): Promise<{ expert: ActiveExpert; plan: CommissionPlan; now: Date; refUrl: string }> {
  const expert = await requireActiveExpert();
  return { expert, plan: await planById(expert.commissionPlanId), now: new Date(), refUrl: shareLink(expert.code, expert.refSlug) };
}

function nextPayoutDate(now: Date, day: number): IsoDate {
  const today = istDate(now);
  const [y, m] = today.split("-").map(Number);
  const dd = String(day).padStart(2, "0");
  if (today < `${today.slice(0, 7)}-${dd}`) return `${today.slice(0, 7)}-${dd}`;
  return `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, "0")}-${dd}`;
}

export interface Wallet {
  /** Approved commission not yet in a payout batch. */
  approved: number;
  approvedCount: number;
  /** Commission on paid orders that were later returned; taken off the next payout. */
  clawback: number;
  nextPayoutOn: IsoDate;
  /** What the next batch would pay, worked out the way the batch does. Zero while held. */
  nextPayout: { gross: number; tds: number; net: number };
  tdsPercent: number;
  /** Why the next batch would hold this payout back, in the expert's words. */
  hold?: string;
  belowMinimum: boolean;
  /** A payout already in this month's open batch. */
  inBatch?: { net: number; status: "draft" | "approved" };
}

/**
 * The expert's wallet, computed the way generateBatch (src/server/payouts.ts) does:
 * approved orders not yet reserved by a batch, less clawbacks, the same holds,
 * and TDS with the yearly threshold and catch-up. Orders already in an open
 * batch are shown separately, not counted again.
 */
export async function wallet(expert: ActiveExpert, plan: CommissionPlan, all: OrderRow[], now: Date): Promise<Wallet> {
  const s = await getSettings();
  const [fy, open, latest, payoutDoc] = await Promise.all([
    fyTotals(expert.id, now),
    PayoutModel.findOne({ expertId: expert.id, status: { $in: ["draft", "approved"] } }, { net: 1, status: 1 }).lean<{ net: number; status: "draft" | "approved" }>(),
    AgreementModel.findOne({}, { _id: 1 }).sort({ publishedAt: -1 }).lean<{ _id: string }>(),
    ExpertModel.findById(expert.id).select("+payout").lean<{ payout?: PayoutDoc }>(),
  ]);
  const approved = all.filter((o) => o.status === "approved" && !o.payoutId);
  const clawback = sum(all.filter((o) => o.state === "returned" && o.paidOutIn && !o.clawedBackIn));
  const gross = sum(approved) - clawback;
  let hold: string | undefined;
  if (approved.length || clawback) {
    if (latest && expert.agreementVersion !== latest._id) hold = "Accept the new partner agreement on your profile to be paid.";
    else if (planTermsPending(expert, plan)) hold = `Accept the ${plan.name} terms on your profile to be paid.`;
    else if (!payoutDoc?.payout?.method) hold = "Add your payout details on your profile to be paid.";
    else if (gross < plan.minPayout) hold = gross < 0 ? "Returns are more than your new commission; the difference carries to next month." : `Below the ${inr(plan.minPayout)} minimum; rolls over to next month.`;
  }
  return {
    approved: sum(approved),
    approvedCount: approved.length,
    clawback,
    nextPayoutOn: nextPayoutDate(now, s.payoutDay),
    // fyTotals already includes an open batch's payout, so the estimate's TDS isn't counted twice.
    nextPayout: !hold && gross > 0 ? tdsFor({ gross, fyGrossBefore: fy.gross, fyTdsBefore: fy.tds, percent: s.tdsPercent, threshold: s.tdsThreshold }) : { gross: 0, tds: 0, net: 0 },
    tdsPercent: s.tdsPercent,
    hold,
    belowMinimum: Boolean(approved.length) && gross < plan.minPayout,
    inBatch: open ? { net: open.net, status: open.status } : undefined,
  };
}

async function funnel(expertId: string, now: Date, days: number) {
  const leads = plainAll<ConsultationRequest>(
    await RequestModel.find({ expertId, slotStart: { $gte: new Date(now.getTime() - days * 86_400_000), $lte: now } }, NO_FEEDBACK).lean(),
  );
  const completed = leads.filter((r) => r.status === "completed");
  const ordered = completed.filter((r) => r.convertedOrderId);
  return {
    assigned: leads.length,
    confirmed: leads.filter((r) => ["confirmed", "completed", "no_show"].includes(r.status)).length,
    completed: completed.length,
    noShow: leads.filter((r) => r.status === "no_show").length,
    recommended: completed.filter((r) => r.recommendedAt).length,
    ordered: ordered.length,
    conversion: completed.length ? Math.round((ordered.length / completed.length) * 100) : 0,
  };
}

/** IST day [start, end) as instants. */
function istDayRange(date: IsoDate) {
  return { $gte: istInstant(date, "00:00"), $lt: istInstant(addDays(date, 1), "00:00") };
}

export async function getDashboard() {
  const { expert, plan, now, refUrl } = await getMe();
  const today = istDate(now);
  const all = await rows(expert, plan, now);
  const live = all.filter((o) => o.status !== "reversed");
  const todays = live.filter((o) => istDate(o.placedAt) === today);
  const month = live.filter((o) => istDate(o.placedAt).slice(0, 7) === today.slice(0, 7));
  const leadsToday = plainAll<ConsultationRequest>(await RequestModel.find({ expertId: expert.id, createdAt: istDayRange(today) }, NO_FEEDBACK).lean());
  const consultationsToday = plainAll<ConsultationRequest>(
    await RequestModel.find({ expertId: expert.id, slotStart: istDayRange(today), status: { $ne: "cancelled" } }, NO_FEEDBACK).sort({ slotStart: 1 }).lean(),
  );

  return {
    expert,
    plan,
    now,
    refUrl,
    today: { earnings: sum(todays), orders: todays.length, pending: todays.filter((o) => o.status === "pending").length },
    month: {
      total: sum(month),
      approved: sum(month.filter((o) => o.status === "approved" || o.status === "paid")),
      pending: sum(month.filter((o) => o.status === "pending")),
    },
    leadsToday: {
      total: leadsToday.length,
      confirmed: leadsToday.filter((r) => r.status === "confirmed").length,
      // "reassigned" is also waiting for FUYL to confirm; "rescheduled" waits for the visitor to accept a new time.
      awaiting: leadsToday.filter((r) => r.status === "requested" || r.status === "reassigned" || r.status === "rescheduled").length,
    },
    funnel: await funnel(expert.id, now, 30),
    hasPayout: Boolean((await ExpertModel.findById(expert.id).select("+payout").lean<{ payout?: { method?: string } }>())?.payout?.method),
    consultationsToday,
    latestOrders: all.slice(0, 5),
    wallet: await wallet(expert, plan, all, now),
  };
}

export type EarningsSource = "all" | "own" | "fuyl";

export async function getEarnings(period: string | undefined, source: EarningsSource) {
  const { expert, plan, now, refUrl } = await getMe();
  const all = await rows(expert, plan, now);
  const months = [...new Set([istDate(now).slice(0, 7), ...all.map((o) => istDate(o.placedAt).slice(0, 7))])].sort().reverse();
  const month = period && months.includes(period) ? period : istDate(now).slice(0, 7);
  const bySource = (o: OrderRow) => source === "all" || (source === "own" ? o.source !== "fuyl_lead" : o.source === "fuyl_lead");
  const inMonth = all.filter((o) => istDate(o.placedAt).slice(0, 7) === month && bySource(o));

  const days = new Map<IsoDate, OrderRow[]>();
  for (const o of inMonth) {
    const d = istDate(o.placedAt);
    days.set(d, [...(days.get(d) ?? []), o]);
  }
  const dayRows = [...days.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, os]) => ({
      date,
      orders: os.length,
      value: os.reduce((s, o) => s + o.netValue, 0),
      pending: sum(os.filter((o) => o.status === "pending")),
      approved: sum(os.filter((o) => o.status === "approved" || o.status === "paid")),
      reversed: sum(os.filter((o) => o.status === "reversed")),
    }));
  const total = dayRows.reduce(
    (t, r) => ({ orders: t.orders + r.orders, value: t.value + r.value, pending: t.pending + r.pending, approved: t.approved + r.approved, reversed: t.reversed + r.reversed }),
    { orders: 0, value: 0, pending: 0, approved: 0, reversed: 0 },
  );
  const pendingAll = all.filter((o) => o.status === "pending");
  const reversedMonth = inMonth.filter((o) => o.status === "reversed");

  return {
    expert,
    plan,
    refUrl,
    month,
    months,
    source,
    summary: { pending: sum(pendingAll), pendingCount: pendingAll.length, reversed: sum(reversedMonth), reversedCount: reversedMonth.length },
    wallet: await wallet(expert, plan, all, now),
    dayRows,
    total,
    orders: inMonth,
    recommendations: plainAll<Recommendation>(await RecommendationModel.find({ expertId: expert.id }).sort({ sentAt: -1 }).limit(50).lean()),
    payouts: plainAll<Payout>(
      await PayoutModel.find({ expertId: expert.id, status: { $in: ["approved", "paid", "failed"] } }, { orderIds: 0 })
        .sort({ period: -1 })
        .limit(24)
        .lean(),
    ),
  };
}

/** One of the signed-in expert's own payout statements. */
export async function getMyStatement(payoutId: string) {
  const { expert } = await getMe();
  const owner = await PayoutModel.findOne({ _id: payoutId, expertId: expert.id, status: { $in: ["approved", "paid", "failed"] } }, { _id: 1 }).lean();
  if (!owner) return null;
  const { getStatement } = await import("./payouts");
  return getStatement(payoutId);
}

const WEEK_ORDER: Weekday[] = [1, 2, 3, 4, 5, 6, 0];

export async function getConsultations(boardDate?: string) {
  const { expert, plan, now } = await getMe();
  const av = expert.availability;
  const today = istDate(now);
  const mine = plainAll<ConsultationRequest>(
    await RequestModel.find({ expertId: expert.id, slotStart: { $gte: new Date(now.getTime() - 45 * 86_400_000) } }, NO_FEEDBACK).lean(),
  );

  // The board covers every day visitors can book: today through the booking horizon.
  const boardDates = Array.from({ length: Math.min(Math.max(av.rules.horizonDays, 1), 30) + 1 }, (_, i) => addDays(today, i));
  let date = boardDate && boardDates.includes(boardDate) ? boardDate : "";
  if (!date) date = boardDates.find((d) => slotBoard(av, d, mine).length) ?? boardDates[1] ?? today;

  const cutoff = now.getTime() - 3_600_000;
  const upcoming = mine.filter((r) => Date.parse(r.slotStart) >= cutoff && r.status !== "cancelled").sort((a, b) => a.slotStart.localeCompare(b.slotStart));
  const recent = mine.filter((r) => Date.parse(r.slotStart) < cutoff).sort((a, b) => b.slotStart.localeCompare(a.slotStart)).slice(0, 8);
  const orderIds = mine.map((r) => r.convertedOrderId).filter(Boolean) as string[];
  const orders = await rows(expert, plan, now, { _id: { $in: orderIds } });

  return {
    expert,
    now,
    availability: av,
    week: WEEK_ORDER.map((d) => ({ day: d, windows: av.weekly[d], slots: slotsInWindows(av.weekly[d], av) })),
    board: { date, slots: slotBoard(av, date, mine), dateIso: istInstant(date, "12:00").toISOString() },
    boardDates,
    pool: leadPool(expert),
    feedback: await expertFeedback(expert.id, { comments: (await getSettings()).expertsSeeFeedbackComments, limit: 20 }),
    consultations: [...upcoming, ...recent],
    orders: Object.fromEntries(orders.map((o) => [o.id, o])),
  };
}

export async function getRecommendContext() {
  const { expert, plan } = await getMe();
  return {
    expert,
    plan,
    leads: plainAll<ConsultationRequest>(await RequestModel.find({ expertId: expert.id, status: "completed" }, NO_FEEDBACK).sort({ slotStart: -1 }).limit(10).lean()),
    recommendations: plainAll<Recommendation>(await RecommendationModel.find({ expertId: expert.id }).sort({ sentAt: -1 }).limit(50).lean()),
  };
}

export async function getContent() {
  const { expert } = await getMe();
  // Leave out the storage id and review internals: items go to client components.
  const items = await ContentModel.find({ expertId: expert.id }, { "file.fileId": 0, "file.storage": 0, checklist: 0, reviewedBy: 0, declaration: 0 }).sort({ submittedAt: -1 }).lean();
  return { expert, items: plainAll<ContentItem>(items) };
}

const CONSULTING_PROFESSIONS: Profession[] = ["nutritionist", "dietitian", "doctor"];

/**
 * Whether visitors can be matched with this expert, in the same terms as
 * POOL_FILTER below, and if not, why (for the expert's own pages).
 */
export function leadPool(e: Pick<Expert, "status" | "profession" | "consultationsOptIn" | "availability">): { inPool: boolean; consulting: boolean; reason?: string } {
  const consulting = CONSULTING_PROFESSIONS.includes(e.profession);
  const hasHours =
    Object.values(e.availability.weekly).some((w) => w.length > 0) || e.availability.overrides.some((o) => o.kind === "extra" && o.windows.length > 0);
  const reason = !consulting
    ? "Free Consultations are for nutritionists, dietitians and doctors. Your code and link still earn commission."
    : e.status === "paused"
      ? "Your account is paused, so FUYL isn't sending you new leads."
      : e.status !== "active"
        ? "Your account isn't active yet, so FUYL can't send you leads."
      : !e.consultationsOptIn
        ? "You chose not to take FUYL leads. Turn it on in Edit profile."
        : !e.availability.acceptingConsultations
          ? "Accepting Free Consultations is turned off."
          : !hasHours
            ? "You haven't opened any hours yet, so visitors can't book you."
            : undefined;
  return { inPool: !reason, consulting, reason };
}

/** Pool of experts visitors can be matched with. Keep in step with leadPool above. */
export const POOL_FILTER = {
  status: "active",
  consultationsOptIn: true,
  "availability.acceptingConsultations": true,
  profession: { $in: ["nutritionist", "dietitian", "doctor"] },
};

export async function poolExperts(): Promise<Pick<Expert, "id" | "availability">[]> {
  return plainAll<Pick<Expert, "id" | "availability">>(await ExpertModel.find(POOL_FILTER, { availability: 1 }).lean());
}

/** Visitor booking: the next dates and their pooled open slots. */
export async function getBookingPool() {
  await connection();
  await connectDB();
  const now = new Date();
  const today = istDate(now);
  const pool = await poolExperts();
  const horizon = Math.max(0, ...pool.map((e) => e.availability.rules.horizonDays));
  const requests = plainAll<ConsultationRequest>(
    // Include new times waiting on a visitor's answer, so a proposed time isn't offered to someone else.
    await RequestModel.find({
      $or: [
        { slotStart: { $gte: now, $lte: new Date(now.getTime() + (horizon + 1) * 86_400_000) } },
        { proposedSlotStart: { $gte: now, $lte: new Date(now.getTime() + (horizon + 1) * 86_400_000) } },
      ],
    }).lean(),
  );
  const days: { date: IsoDate; weekday: Weekday; slots: { time: string; start: string }[] }[] = [];
  for (let d = 0; d <= horizon && days.length < 10; d++) {
    const date = addDays(today, d);
    days.push({ date, weekday: weekdayOf(date), slots: pooledSlots(pool, requests, date, now).map(({ time, start }) => ({ time, start })) });
  }
  return { days: days.filter((d, i) => d.slots.length || i < 7) };
}

/* ------------------------------ Signup ---------------------------------- */

export interface PayoutSummary {
  method?: "upi" | "bank";
  upiId?: string;
  accountName?: string;
  bankLast4?: string;
  ifsc?: string;
  panLast4?: string;
  gstin?: string;
  billingAddress?: string;
}

export interface AgreementView {
  version: string;
  title: string;
  body: string;
  clauses: { id: string; label: string }[];
  publishedAt: string;
  /** Current TDS settings, for the commission card. */
  tds: { percent: number; threshold: number };
}

export async function currentAgreement(): Promise<AgreementView> {
  await connection();
  await connectDB();
  const a = await AgreementModel.findOne().sort({ publishedAt: -1 }).lean();
  if (!a) throw new Error("No partner agreement published. Run `npm run seed`.");
  const v = plain<Omit<AgreementView, "version" | "tds"> & { id: string }>(a);
  const s = await getSettings();
  return { version: v.id, title: v.title, body: v.body, clauses: v.clauses, publishedAt: v.publishedAt, tds: { percent: s.tdsPercent, threshold: s.tdsThreshold } };
}

export async function agreementByVersion(version: string): Promise<AgreementView | null> {
  await connection();
  await connectDB();
  const a = await AgreementModel.findById(version).lean();
  if (!a) return null;
  const v = plain<Omit<AgreementView, "version" | "tds"> & { id: string }>(a);
  const s = await getSettings();
  return { version: v.id, title: v.title, body: v.body, clauses: v.clauses, publishedAt: v.publishedAt, tds: { percent: s.tdsPercent, threshold: s.tdsThreshold } };
}

export async function getSignup() {
  const expert = await requireExpert();
  await connectDB();
  if (!expert.offerFlow && !expert.agreementAcceptedAt) {
    const { moveOpenApplications } = await import("./offer-flow");
    if (await moveOpenApplications(expert.id)) expert.offerFlow = true;
  }
  const [docs, payoutDoc, agreement, plan, standard, acceptance] = await Promise.all([
    DocumentModel.find({ expertId: expert.id }).sort({ uploadedAt: 1 }).lean(),
    ExpertModel.findById(expert.id).select("+payout").lean<{ payout?: PayoutDoc }>(),
    currentAgreement(),
    expert.commissionPlanId ? planById(expert.commissionPlanId).catch(() => standardPlan()) : standardPlan(),
    standardPlan(),
    AcceptanceModel.findOne({ expertId: expert.id }).sort({ acceptedAt: -1 }).lean(),
  ]);
  const verifyLink = expert.email && !expert.emailVerifiedAt ? await devVerifyLink(expert.id) : undefined;
  const { shopPrices } = await import("./shop-prices");
  const { getMatrix } = await import("./score-matrix");
  const [prices, matrix] = await Promise.all([shopPrices(), getMatrix()]);
  const p = payoutDoc?.payout;
  const payout: PayoutSummary | null = p?.method
    ? { method: p.method, upiId: p.upiId, accountName: p.accountName, bankLast4: p.bankLast4, ifsc: p.ifsc, panLast4: p.panLast4, gstin: p.gstin, billingAddress: p.billingAddress }
    : null;
  const docList = plainAll<ExpertDocument & { fileId?: string; storage?: unknown }>(docs).map((d) => { delete d.fileId; delete d.storage; return d as ExpertDocument; });
  return {
    expert,
    documents: docList,
    payout,
    agreement,
    plan,
    /** FUYL's standard plan, to show what they changed. */
    standard,
    /** One unit of each product at the shop's current price, for worked examples. */
    prices,
    /** The questions and answers for "About your practice" (points stay on the server side of the UI). */
    practiceQuestions: matrix.questions.map((q) => ({ id: q.id, question: q.question, options: q.options.map((o) => o.label) })),
    acceptance: acceptance ? plain<{ version: string; acceptedAt: string; comments?: { clauseId: string; label: string; text: string }[]; note?: string }>(acceptance) : null,
    /** Development/demo only: the unsent email confirmation link. */
    verifyLink,
  };
}

export async function getPayoutSummary(): Promise<PayoutSummary | null> {
  const e = await requireExpert();
  const doc = await ExpertModel.findById(e.id).select("+payout").lean<{ payout?: PayoutDoc }>();
  const p = doc?.payout;
  return p?.method ? { method: p.method, upiId: p.upiId, accountName: p.accountName, bankLast4: p.bankLast4, ifsc: p.ifsc, panLast4: p.panLast4, gstin: p.gstin, billingAddress: p.billingAddress } : null;
}

/** Who a feedback link is for. Public: shows first names only. */
export async function feedbackTarget(id: string) {
  await connection();
  if (!/^[\w-]{4,40}$/.test(id)) return null;
  await connectDB();
  const r = await RequestModel.findOne({ _id: id, status: "completed" }, { visitor: 1, expertId: 1, feedback: 1 }).lean<{
    visitor: { name: string };
    expertId?: string;
    feedback?: { at?: Date };
  }>();
  if (!r) return null;
  const e = r.expertId ? await ExpertModel.findById(r.expertId, { displayName: 1, fullName: 1 }).lean<{ displayName?: string; fullName?: string }>() : null;
  return { firstName: r.visitor.name.split(" ")[0], expertName: e?.displayName || e?.fullName || "your FUYL expert", done: Boolean(r.feedback?.at) };
}

/** When FUYL opened an approved expert's locked details for edits after a query: the time it closes, while it's still open. */
export const editsOpenUntil = (e: Pick<Expert, "editableUntil">): string | undefined =>
  e.editableUntil && Date.parse(e.editableUntil) > Date.now() ? e.editableUntil : undefined;
