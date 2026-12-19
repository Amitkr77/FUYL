import mongoose from "mongoose";
import { frozenCommission } from "@/lib/commission";
import { financialYear, tdsFor } from "@/lib/tds";
import { encrypt } from "@/server/crypto";
import {
  AdminModel,
  AgreementModel,
  BatchModel,
  ContentModel,
  ExpertModel,
  OrderModel,
  PayoutModel,
  PlanModel,
  RecommendationModel,
  RequestModel,
  SettingsModel,
} from "@/server/models";
import { DEFAULT_SETTINGS } from "@/server/settings";
import { AGREEMENT_V1 } from "./agreement";
import { createSampleDb } from "./sample-data";

const toDoc = <T extends { id: string }>({ id, ...rest }: T) => ({ _id: id, ...rest });

/** Sample payout details. The bank account is encrypted only when PII_ENCRYPTION_KEY is set. */
function samplePayout(method: "upi" | "bank", who: string, panLast4: string) {
  if (method === "upi") return { method, upiId: `${who}@okbank`, panLast4, panEnc: tryEncrypt(`ABCPR${panLast4}F`), updatedAt: new Date() };
  return { method, accountName: who, bankLast4: "4410", bankAccountEnc: tryEncrypt("50100012344410"), ifsc: "HDFC0000123", panLast4, panEnc: tryEncrypt(`ABCPS${panLast4}K`), updatedAt: new Date() };
}
function tryEncrypt(v: string) {
  try {
    return encrypt(v);
  } catch {
    return undefined;
  }
}

/**
 * Seed reference data (commission plans, the partner agreement, programme
 * settings, the first admins) and, unless `sample` is false, sample experts
 * with consultations, orders, a paid payout batch and content.
 * Idempotent: reference data is only inserted when missing, so edits made in
 * the admin panel survive a re-seed; sample data is added only to an empty
 * experts collection.
 */
export async function seed(opts: { reset?: boolean; sample?: boolean } = {}) {
  const { reset = false, sample = true } = opts;
  if (reset) {
    await mongoose.connection.db!.dropDatabase();
    console.log("seed: database dropped");
  }
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));

  const now = new Date();
  const data = createSampleDb(now);
  for (const plan of data.plans) await PlanModel.updateOne({ _id: plan.id }, { $setOnInsert: toDoc(plan) }, { upsert: true });
  await AgreementModel.updateOne({ _id: AGREEMENT_V1._id }, { $setOnInsert: { ...AGREEMENT_V1, publishedAt: new Date("2026-12-18T00:00:00Z") } }, { upsert: true });
  await SettingsModel.updateOne({ _id: "programme" }, { $setOnInsert: { value: DEFAULT_SETTINGS } }, { upsert: true });
  console.log(`seed: ${data.plans.length} commission plans, agreement ${AGREEMENT_V1._id}, programme settings`);

  if (!sample) return;

  // Sample admins (development only: real admins are added with `npm run admin:create`).
  if (!(await AdminModel.estimatedDocumentCount())) {
    await AdminModel.insertMany([
      { _id: "adm-ops", name: "Riya (FUYL ops)", phone: "+919876500009", email: "ops@example.com", role: "super_admin", active: true },
      { _id: "adm-team", name: "Arun (FUYL team)", phone: "+919876500008", email: "team@example.com", role: "admin", active: true },
    ]);
    console.log("seed: admins: super admin 98765 00009, admin 98765 00008");
  }

  if (await ExpertModel.estimatedDocumentCount()) {
    console.log("seed: experts exist, sample data skipped (use --reset to start over)");
    return;
  }
  const payoutFor: Record<string, ReturnType<typeof samplePayout>> = {
    "exp-ananya": samplePayout("upi", "ananya", "4321"),
    "exp-meghna": samplePayout("upi", "meghna", "8765"),
    "exp-kabir": samplePayout("bank", "Kabir Shah", "1098"),
  };
  await ExpertModel.insertMany(
    data.experts.map((e) =>
      toDoc({ ...e, agreementVersion: AGREEMENT_V1._id, emailVerifiedAt: new Date(now.getTime() - 60 * 86_400_000), approvedAt: new Date(now.getTime() - 60 * 86_400_000), payout: payoutFor[e.id] }),
    ),
  );
  await RequestModel.insertMany(data.requests.map(toDoc));

  // Orders carry the commission frozen at attribution, as webhooks would have recorded it.
  const plans = new Map(data.plans.map((p) => [p.id, p]));
  const planOf = new Map(data.experts.map((e) => [e.id, plans.get(e.commissionPlanId!)!]));
  const orders = data.orders.map((o) => {
    const plan = planOf.get(o.expertId)!;
    return {
      ...o,
      commission: frozenCommission(plan, o),
      planId: plan.id,
      planVersion: plan.version,
      rule: o.source === "fuyl_lead" ? ("consultation_lead" as const) : o.source,
      code: o.source === "code" ? data.experts.find((e) => e.id === o.expertId)?.code : undefined,
    };
  });

  // Last month's payout: one paid batch for the orders the sample marks as paid.
  const marker = orders.find((o) => o.paidOutIn)?.paidOutIn;
  if (marker) {
    const period = marker.replace("payout-", "");
    const batchId = `bat-${period}`;
    const paidAt = new Date(`${now.toISOString().slice(0, 7)}-0${DEFAULT_SETTINGS.payoutDay}T06:30:00Z`);
    const payouts: (Record<string, unknown> & { gross: number; tds: number; net: number })[] = [];
    for (const e of data.experts) {
      const mine = orders.filter((o) => o.expertId === e.id && o.paidOutIn === marker);
      if (!mine.length) continue;
      const gross = mine.reduce((s, o) => s + o.commission, 0);
      const t = tdsFor({ gross, fyGrossBefore: 0, fyTdsBefore: 0, percent: DEFAULT_SETTINGS.tdsPercent, threshold: DEFAULT_SETTINGS.tdsThreshold });
      const id = `pay-${period}-${e.id}`;
      for (const o of mine) o.paidOutIn = id;
      payouts.push({
        _id: id,
        batchId,
        period,
        expertId: e.id,
        expertName: e.fullName,
        orderIds: mine.map((o) => o.id),
        ...t,
        financialYear: financialYear(paidAt),
        method: payoutFor[e.id]?.method,
        payoutLabel: e.payoutLabel,
        status: "paid",
        utr: `HDFCN${period.replace("-", "")}${String(payouts.length + 1).padStart(6, "0")}`,
        paidAt,
      });
    }
    const sum = (k: "gross" | "tds" | "net") => payouts.reduce((s, p) => s + p[k], 0);
    await PayoutModel.insertMany(payouts);
    await BatchModel.create({
      _id: batchId,
      period,
      status: "paid",
      createdAt: new Date(paidAt.getTime() - 2 * 86_400_000),
      createdBy: "adm-team",
      approvedAt: new Date(paidAt.getTime() - 86_400_000),
      approvedBy: "adm-ops",
      gross: sum("gross"),
      tds: sum("tds"),
      net: sum("net"),
      count: payouts.length,
      skipped: [],
    });
  }
  await OrderModel.insertMany(orders.map(toDoc));
  await RecommendationModel.insertMany(data.recommendations.map(toDoc));
  await ContentModel.insertMany(data.content.map((c) => toDoc({ ...c, declaration: true })));
  console.log(
    `seed: ${data.experts.length} experts, ${data.requests.length} consultations, ${orders.length} orders, ` +
      `${data.recommendations.length} recommendations, ${data.content.length} content items, last month's payout batch`,
  );
  console.log("seed: sign in as Ananya Rao with 98765 00001, or as admin with 98765 00009 (OTP appears in the dev server console)");
}
