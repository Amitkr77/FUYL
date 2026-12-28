import "server-only";
import { commissionFor } from "@/lib/commission";
import type { CommissionPlan, Expert, Order, Payout, PayoutBatch } from "@/lib/domain/types";
import { dayMonthLong, inr, monthYear } from "@/lib/format";
import { planTermsPending } from "@/lib/signup";
import { financialYear, tdsFor } from "@/lib/tds";
import { istDate } from "@/lib/time";
import { audit } from "./audit";
import { newId } from "./crypto";
import { connectDB } from "./db";
import { env } from "./env";
import { notify } from "./messaging";
import { AgreementModel, BatchModel, ExpertModel, OrderModel, PayoutModel, PlanModel, type PayoutDoc } from "./models";
import { plain, plainAll } from "./serialize";
import { loadSettings } from "./settings";

/**
 * Monthly payouts (spec "Payout cycle"):
 *  1. total each expert's Approved commission (past the hold period, unpaid),
 *     less commission on orders returned after they were paid;
 *  2. deduct TDS (financial-year threshold), show gross, TDS and net;
 *  3. a super admin approves the batch;
 *  4. admins mark each payout paid with its UTR (or failed, which releases the orders);
 *  5. each expert gets a statement.
 * Orders are reserved for a payout while its batch is open, so nothing is paid twice.
 */

type Result<T = undefined> = { ok: true; message?: string; data?: T } | { ok: false; error: string };

const DAY = 86_400_000;
export const commissionOf = (plan: CommissionPlan | undefined, o: Order) => o.commission ?? (plan ? commissionFor(plan, o) : 0);

export async function generateBatch(actor: string, now = new Date()): Promise<Result<{ batchId: string }>> {
  await connectDB();
  const period = istDate(now).slice(0, 7);
  const open = await BatchModel.findOne({ status: { $in: ["draft", "approved"] } }).lean<{ period: string }>();
  if (open) return { ok: false, error: `The ${monthYear(`${open.period}-01T12:00:00+05:30`)} batch is still open. Finish or discard it first.` };
  // Claim the single open-batch slot first, so two admins preparing at once can't both reserve the same orders.
  const batchId = newId("bat");
  try {
    await BatchModel.create({ _id: batchId, period, status: "draft", open: true, createdAt: now, createdBy: actor, gross: 0, tds: 0, net: 0, count: 0, skipped: [] });
  } catch {
    return { ok: false, error: "Another batch is being prepared right now. Reload the page." };
  }

  const settings = await loadSettings();
  const fy = financialYear(now);
  const latest = await AgreementModel.findOne().sort({ publishedAt: -1 }).lean<{ _id: string }>();
  const plans = new Map(plainAll<CommissionPlan>(await PlanModel.find().lean()).map((p) => [p.id, p]));
  const experts = await ExpertModel.find({ status: { $in: ["active", "paused", "suspended"] }, commissionPlanId: { $exists: true } })
    .select("+payout")
    .lean<{ _id: string; fullName: string; status: string; commissionPlanId: string; agreementVersion?: string; planTerms?: Expert["planTerms"]; payoutLabel?: string; payout?: PayoutDoc }[]>();

  const skipped: PayoutBatch["skipped"] = [];
  const payouts: Record<string, unknown>[] = [];
  const reserve: { payoutId: string; orderIds: string[]; clawIds: string[] }[] = [];

  for (const e of experts) {
    const plan = plans.get(e.commissionPlanId);
    const holdCutoff = new Date(now.getTime() - (plan?.holdDays ?? 7) * DAY);
    const [earned, clawed] = await Promise.all([
      OrderModel.find({ expertId: e._id, state: "delivered", deliveredAt: { $lte: holdCutoff }, paidOutIn: { $exists: false }, payoutId: { $exists: false } }).lean(),
      OrderModel.find({ expertId: e._id, state: "returned", paidOutIn: { $exists: true }, clawedBackIn: { $exists: false } }).lean(),
    ]);
    const earnedRows = plainAll<Order>(earned);
    const clawRows = plainAll<Order>(clawed);
    const gross = earnedRows.reduce((s, o) => s + commissionOf(plan, o), 0) - clawRows.reduce((s, o) => s + commissionOf(plan, o), 0);
    if (!earnedRows.length && !clawRows.length) continue;
    const skip = (reason: string) => skipped.push({ expertId: e._id, name: e.fullName, reason, amount: gross });
    // Suspended experts can't sign in to accept new terms, but commission they already earned is still paid.
    const canAccept = e.status !== "suspended";
    if (canAccept && latest && e.agreementVersion !== latest._id) {
      skip(`Waiting for agreement ${latest._id} to be accepted`);
      continue;
    }
    if (canAccept && planTermsPending(e, plan)) {
      skip(`Waiting for the ${plan?.name} terms (version ${plan?.termsVersion ?? 1}) to be accepted`);
      continue;
    }
    if (!e.payout?.method) {
      skip("No payout details");
      continue;
    }
    if (gross < (plan?.minPayout ?? 0)) {
      skip(gross < 0 ? "Returns exceed new commission; carried to next month" : `Below the ${inr(plan?.minPayout ?? 0)} minimum; rolls over`);
      continue;
    }
    const before = await PayoutModel.aggregate<{ gross: number; tds: number }>([
      { $match: { expertId: e._id, financialYear: fy, status: { $ne: "failed" } } },
      { $group: { _id: null, gross: { $sum: "$gross" }, tds: { $sum: "$tds" } } },
    ]);
    const t = tdsFor({ gross, fyGrossBefore: before[0]?.gross ?? 0, fyTdsBefore: before[0]?.tds ?? 0, percent: settings.tdsPercent, threshold: settings.tdsThreshold });
    const payoutId = newId("pay");
    payouts.push({
      _id: payoutId,
      batchId,
      period,
      expertId: e._id,
      expertName: e.fullName,
      orderIds: [...earnedRows.map((o) => o.id), ...clawRows.map((o) => o.id)],
      gross: t.gross,
      tds: t.tds,
      net: t.net,
      financialYear: fy,
      method: e.payout.method,
      payoutLabel: e.payoutLabel,
      payTo: { method: e.payout.method, upiId: e.payout.upiId, accountName: e.payout.accountName, bankAccountEnc: e.payout.bankAccountEnc, bankLast4: e.payout.bankLast4, ifsc: e.payout.ifsc },
      status: "draft",
    });
    reserve.push({ payoutId, orderIds: earnedRows.map((o) => o.id), clawIds: clawRows.map((o) => o.id) });
  }

  if (!payouts.length) {
    await BatchModel.deleteOne({ _id: batchId });
    if (!skipped.length) return { ok: false, error: "No approved commission to pay yet." };
    return { ok: false, error: `Nobody can be paid yet. Held back: ${skipped.map((s) => `${s.name} (${s.reason.charAt(0).toLowerCase()}${s.reason.slice(1)})`).join("; ")}.` };
  }
  const sum = (k: "gross" | "tds" | "net") => payouts.reduce((s, p) => s + (p[k] as number), 0);
  await BatchModel.updateOne({ _id: batchId }, { $set: { gross: sum("gross"), tds: sum("tds"), net: sum("net"), count: payouts.length, skipped } });
  if (payouts.length) await PayoutModel.insertMany(payouts);
  for (const r of reserve) {
    if (r.orderIds.length) await OrderModel.updateMany({ _id: { $in: r.orderIds }, payoutId: { $exists: false } }, { $set: { payoutId: r.payoutId } });
    if (r.clawIds.length) await OrderModel.updateMany({ _id: { $in: r.clawIds } }, { $set: { clawedBackIn: r.payoutId } });
  }
  await audit({ actor, action: "payout.batch_generated", object: batchId, after: { period, count: payouts.length, net: sum("net"), skipped: skipped.length } });
  return { ok: true, message: `Batch ready: ${payouts.length} payouts, ${inr(sum("net"))} net.`, data: { batchId } };
}

/** Release every order a payout reserved (discarded batch or failed payment). */
async function release(payoutIds: string[]) {
  await OrderModel.updateMany({ payoutId: { $in: payoutIds }, paidOutIn: { $exists: false } }, { $unset: { payoutId: 1 } });
  await OrderModel.updateMany({ clawedBackIn: { $in: payoutIds } }, { $unset: { clawedBackIn: 1 } });
}

export async function discardBatch(batchId: string, actor: string): Promise<Result> {
  await connectDB();
  const b = await BatchModel.findById(batchId).lean<{ status: string }>();
  if (!b) return { ok: false, error: "Batch not found." };
  if (b.status !== "draft") return { ok: false, error: "Only a draft batch can be discarded." };
  const ids = (await PayoutModel.find({ batchId }, { _id: 1 }).lean<{ _id: string }[]>()).map((p) => p._id);
  await release(ids);
  await PayoutModel.deleteMany({ batchId });
  await BatchModel.deleteOne({ _id: batchId, status: "draft" });
  await audit({ actor, action: "payout.batch_discarded", object: batchId });
  return { ok: true, message: "Batch discarded; its orders are back in the pool." };
}

export async function approveBatch(batchId: string, actor: string): Promise<Result> {
  await connectDB();
  const res = await BatchModel.updateOne({ _id: batchId, status: "draft" }, { $set: { status: "approved", approvedAt: new Date(), approvedBy: actor } });
  if (!res.modifiedCount) return { ok: false, error: "Only a draft batch can be approved." };
  await PayoutModel.updateMany({ batchId, status: "draft" }, { $set: { status: "approved" } });
  // A payout the TDS catch-up reduced to ₹0 needs no transfer: settle it now.
  const nil = await PayoutModel.find({ batchId, status: "approved", net: { $lte: 0 } }, { _id: 1 }).lean<{ _id: string }[]>();
  for (const p of nil) await settle(p._id, "NIL-TDS-ONLY");
  await audit({ actor, action: "payout.batch_approved", object: batchId, after: { settledWithoutTransfer: nil.length } });
  await closeIfDone(batchId);
  return {
    ok: true,
    message: `Batch approved. Pay each expert, then record the UTRs.${nil.length ? ` ${nil.length} payout${nil.length === 1 ? " was" : "s were"} ₹0 after TDS and ${nil.length === 1 ? "is" : "are"} marked settled.` : ""}`,
  };
}

async function closeIfDone(batchId: string) {
  const left = await PayoutModel.countDocuments({ batchId, status: { $in: ["draft", "approved"] } });
  if (left) return;
  const paid = await PayoutModel.countDocuments({ batchId, status: "paid" });
  await BatchModel.updateOne({ _id: batchId, status: "approved" }, { $set: { status: paid ? "paid" : "closed" }, $unset: { open: 1 } });
}

/** Mark a payout paid and its orders paid out. Returns the payout, or null if it wasn't approved and unpaid. */
async function settle(payoutId: string, utr: string): Promise<Payout | null> {
  const p = await PayoutModel.findOneAndUpdate({ _id: payoutId, status: "approved" }, { $set: { status: "paid", utr, paidAt: new Date() } }, { returnDocument: "after" }).lean();
  if (!p) return null;
  await OrderModel.updateMany({ payoutId }, { $set: { paidOutIn: payoutId } });
  return plain<Payout>(p);
}

export async function markPaid(payoutId: string, utr: string, actor: string): Promise<Result> {
  const clean = utr.trim().toUpperCase();
  if (!/^[A-Z0-9]{6,30}$/.test(clean)) return { ok: false, error: `"${utr}" doesn't look like a UTR (6–30 letters and digits).` };
  await connectDB();
  const payout = await settle(payoutId, clean);
  if (!payout) return { ok: false, error: "Only an approved, unpaid payout can be marked paid." };
  await closeIfDone(payout.batchId);
  await audit({ actor, action: "payout.paid", object: payoutId, after: { utr: clean, net: payout.net } });

  const e = await ExpertModel.findById(payout.expertId, { fullName: 1, phone: 1, email: 1 }).lean<{ fullName: string; phone: string; email?: string }>();
  if (e) {
    const v = {
      name: e.fullName.split(" ")[0],
      period: monthYear(`${payout.period}-01T12:00:00+05:30`),
      gross: payout.gross.toLocaleString("en-IN"),
      tds: payout.tds.toLocaleString("en-IN"),
      net: payout.net.toLocaleString("en-IN"),
      utr: clean,
      payoutLabel: payout.payoutLabel ?? "your account",
      statementLink: new URL(`/earnings/statements/${payoutId}`, env().APP_URL).toString(),
    };
    await notify("expert.payout_paid.whatsapp", e.phone, v, { expertId: payout.expertId });
    await notify("expert.payout_paid.email", e.email, v, { expertId: payout.expertId });
  }
  return { ok: true, message: `Marked paid (${clean}). Statement sent.` };
}

export async function markFailed(payoutId: string, reason: string, actor: string): Promise<Result> {
  await connectDB();
  const p = await PayoutModel.findOneAndUpdate(
    { _id: payoutId, status: "approved" },
    { $set: { status: "failed", failureReason: reason.trim().slice(0, 200) || "Payment failed" } },
    { returnDocument: "after" },
  ).lean<{ batchId: string }>();
  if (!p) return { ok: false, error: "Only an approved, unpaid payout can be marked failed." };
  await release([payoutId]);
  await closeIfDone(p.batchId);
  await audit({ actor, action: "payout.failed", object: payoutId, after: { reason } });
  return { ok: true, message: "Marked failed. The commission rolls into next month's batch." };
}

/** "payoutId-or-expert-code, UTR" per line, from the bank's file. */
export async function markPaidBulk(text: string, batchId: string, actor: string): Promise<Result> {
  await connectDB();
  const rows = await PayoutModel.find({ batchId, status: "approved" }).lean<{ _id: string; expertId: string }[]>();
  const codes = new Map(
    (await ExpertModel.find({ _id: { $in: rows.map((r) => r.expertId) } }, { code: 1 }).lean<{ _id: string; code?: string }[]>()).map((e) => [e.code?.toUpperCase(), e._id]),
  );
  const done: string[] = [];
  const errors: string[] = [];
  for (const line of text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    const [who, utr] = line.split(/[,\t;]+/).map((x) => x.trim());
    const expertId = codes.get(who?.toUpperCase());
    const row = rows.find((r) => r._id === who || (expertId && r.expertId === expertId));
    if (!row || !utr) {
      errors.push(`${who || line}: no matching approved payout`);
      continue;
    }
    const r = await markPaid(row._id, utr, actor);
    if (r.ok) done.push(row._id);
    else errors.push(`${who}: ${r.error}`);
  }
  if (!done.length) return { ok: false, error: errors.join("; ") || "Nothing to mark." };
  return { ok: true, message: `${done.length} marked paid.${errors.length ? ` Not matched: ${errors.join("; ")}` : ""}` };
}

/* -------------------------------- Statement -------------------------------- */

export interface Statement {
  payout: Payout;
  lines: { id: string; storeOrderId: string; date: string; customer: string; product: string; netValue: number; grossValue?: number; commission: number; clawback: boolean }[];
  expert: { name: string; code?: string; panLast4?: string; gstin?: string; billingAddress?: string };
}

export async function getStatement(payoutId: string): Promise<Statement | null> {
  await connectDB();
  const p = await PayoutModel.findById(payoutId).lean();
  if (!p) return null;
  const payout = plain<Payout>(p);
  const e = await ExpertModel.findById(payout.expertId).select("+payout").lean<{ fullName: string; code?: string; commissionPlanId?: string; payout?: PayoutDoc }>();
  const plan = e?.commissionPlanId ? plain<CommissionPlan>(await PlanModel.findById(e.commissionPlanId).lean()) : undefined;
  const orders = plainAll<Order>(await OrderModel.find({ _id: { $in: payout.orderIds } }).sort({ placedAt: 1 }).lean());
  return {
    payout,
    lines: orders.map((o) => {
      const claw = o.clawedBackIn === payoutId;
      return {
        id: o.id,
        storeOrderId: `••••${o.storeOrderId.slice(-4)}`,
        date: dayMonthLong(o.placedAt),
        customer: `${o.customerFirstName}${o.customerCity ? `, ${o.customerCity}` : ""}`,
        product: o.product,
        netValue: o.netValue,
        grossValue: o.grossValue,
        commission: claw ? -commissionOf(plan, o) : commissionOf(plan, o),
        clawback: claw,
      };
    }),
    expert: { name: e?.fullName ?? payout.expertName, code: e?.code, panLast4: e?.payout?.panLast4, gstin: e?.payout?.gstin, billingAddress: e?.payout?.billingAddress },
  };
}
