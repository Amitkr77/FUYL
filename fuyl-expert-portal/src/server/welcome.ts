import "server-only";
import { connectDB } from "./db";
import { env, shareLink } from "./env";

const appUrl = (p: string) => new URL(p, env().APP_URL).toString();
import { DiscountCodeModel, ExpertModel, PlanModel } from "./models";
import { notify } from "./messaging";

/**
 * The welcome message (WhatsApp + email) tells a newly approved expert to share their code,
 * so it only goes out once that code works in Shopify: synced automatically, or created by
 * hand and ticked off. Until then it's held (welcomeHeldAt) and sent when the code is ready.
 */

/** Is the expert's main code live in Shopify? */
export async function mainCodeReady(code: string): Promise<boolean> {
  await connectDB();
  const doc = await DiscountCodeModel.findById(code, { status: 1 }).lean<{ status?: string }>();
  return doc?.status === "synced" || doc?.status === "manual";
}

type WelcomeExpert = { _id: string; fullName: string; phone: string; email?: string; code?: string; refSlug?: string; commissionPlanId?: string };

async function send(e: WelcomeExpert) {
  const plan = e.commissionPlanId ? await PlanModel.findById(e.commissionPlanId, { name: 1, customerDiscountPercent: 1 }).lean<{ name: string; customerDiscountPercent: number }>() : null;
  const code = e.code!;
  const link = shareLink(code, e.refSlug ?? "").replace(/^https?:\/\//, "");
  const v = { name: e.fullName.split(" ")[0], code, link, portalLink: appUrl("/dashboard"), discount: plan?.customerDiscountPercent ?? 0, planName: plan?.name ?? "" };
  await notify("expert.welcome.whatsapp", e.phone, v, { expertId: e._id });
  await notify("expert.welcome.email", e.email, v, { expertId: e._id });
}

const FIELDS = { fullName: 1, phone: 1, email: 1, code: 1, refSlug: 1, commissionPlanId: 1, status: 1 };

/** Right after approval: send the welcome now if the code is live, otherwise hold it. Returns true when sent. */
export async function welcomeOrHold(expertId: string): Promise<boolean> {
  await connectDB();
  const e = await ExpertModel.findById(expertId, FIELDS).lean<WelcomeExpert>();
  if (!e?.code) return false;
  if (await mainCodeReady(e.code)) {
    await send(e);
    return true;
  }
  await ExpertModel.updateOne({ _id: expertId }, { $set: { welcomeHeldAt: new Date() } });
  return false;
}

/** After a sync or a hand-created code: send a held welcome once the code is live. Sends at most once. */
export async function releaseHeldWelcome(expertId: string): Promise<boolean> {
  await connectDB();
  const e = await ExpertModel.findOne({ _id: expertId, welcomeHeldAt: { $exists: true }, status: "active" }, FIELDS).lean<WelcomeExpert>();
  if (!e?.code || !(await mainCodeReady(e.code))) return false;
  // Claim it first, so two syncs at once can't both send.
  const claimed = await ExpertModel.updateOne({ _id: expertId, welcomeHeldAt: { $exists: true } }, { $unset: { welcomeHeldAt: 1 } });
  if (!claimed.modifiedCount) return false;
  await send(e);
  return true;
}
