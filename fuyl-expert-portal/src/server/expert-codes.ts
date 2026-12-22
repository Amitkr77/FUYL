import "server-only";
import { codeCandidates } from "@/lib/codes";
import type { Profession } from "@/lib/domain/types";
import { ExpertModel, PlanModel } from "./models";

/** Taken as a live code, a campaign code or another applicant's proposed code. */
export async function codeTaken(code: string, exceptId?: string) {
  return Boolean(await ExpertModel.exists({ _id: { $ne: exceptId }, $or: [{ code }, { extraCodes: code }, { proposedCode: code }] }));
}

/** The first free code in the FE + profession + name + discount format. */
export async function freeCode(e: { id: string; fullName: string; profession: Profession }, discount: number): Promise<string> {
  for (const c of codeCandidates(e.fullName, e.profession, discount)) if (!(await codeTaken(c, e.id))) return c;
  return `FE${Date.now() % 1_000_000}`;
}

/**
 * Keep an applicant's proposed code in step with their name, profession and
 * plan discount. Approved experts keep their live code; nothing changes then.
 */
export async function refreshProposedCode(expertId: string): Promise<string | undefined> {
  const e = await ExpertModel.findById(expertId, { fullName: 1, profession: 1, code: 1, proposedCode: 1, commissionPlanId: 1 }).lean<{
    _id: string;
    fullName?: string;
    profession?: Profession;
    code?: string;
    proposedCode?: string;
    commissionPlanId?: string;
  }>();
  if (!e || e.code || !e.fullName || !e.profession) return e?.code ?? e?.proposedCode;
  const plan = e.commissionPlanId
    ? await PlanModel.findById(e.commissionPlanId, { customerDiscountPercent: 1 }).lean<{ customerDiscountPercent?: number }>()
    : await PlanModel.findOne({ categories: e.profession }, { customerDiscountPercent: 1 }).lean<{ customerDiscountPercent?: number }>();
  const discount = plan?.customerDiscountPercent ?? 10;
  const wanted = codeCandidates(e.fullName, e.profession, discount);
  // Keep the current one if it still matches this name, profession and discount.
  if (e.proposedCode && wanted.includes(e.proposedCode)) return e.proposedCode;
  const code = await freeCode({ id: e._id, fullName: e.fullName, profession: e.profession }, discount);
  await ExpertModel.updateOne({ _id: e._id, code: { $exists: false } }, { $set: { proposedCode: code } });
  return code;
}

/** After a plan's client discount changes: applicants on it (or defaulting to it) get a matching code. */
export async function refreshProposedCodes(planId: string) {
  const plan = await PlanModel.findById(planId, { categories: 1 }).lean<{ categories?: string[] }>();
  const ids = await ExpertModel.find(
    { code: { $exists: false }, $or: [{ commissionPlanId: planId }, { commissionPlanId: { $exists: false }, profession: { $in: plan?.categories ?? [] } }] },
    { _id: 1 },
  ).lean<{ _id: string }[]>();
  for (const x of ids) await refreshProposedCode(x._id);
}
