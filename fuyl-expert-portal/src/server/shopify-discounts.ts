import "server-only";
import { connectDB } from "./db";
import { shopifyConnected, shopifyGql } from "./shopify-client";
import { DiscountCodeModel, ExpertModel, PlanModel } from "./models";
import { loadSettings } from "./settings";

/**
 * Keeps each expert's discount codes (main code and campaign codes) as real
 * discount codes in Shopify, at their plan's client discount:
 *
 *   approved / paused  → code exists and is active, at the plan's %
 *   suspended          → code deactivated
 *   campaign code removed → code deleted
 *   plan or plan % changes → every code on the plan updated
 *
 * Uses the Shopify Admin GraphQL API (see shopify-client; needs write_discounts). Without them, codes are recorded as "not set up" and
 * must be created in Shopify by hand. Failures are kept and retried by the cron job.
 */

export const shopifyConfigured = shopifyConnected;

/** Connected and switched on in Settings (off by default: the FUYL team creates codes by hand). */
export const shopifyAuto = async () => shopifyConfigured() && (await loadSettings()).shopifyAutoCodes;

/** not_configured: waiting for the team to create it by hand; manual: they did. */
export type CodeSyncStatus = "synced" | "failed" | "not_configured" | "manual";
export interface CodeSyncRow {
  code: string;
  percent: number;
  active: boolean;
  status: CodeSyncStatus;
  error?: string;
  syncedAt?: string;
}

type UserError = { field?: string[]; message: string };

const gql = <T,>(query: string, variables: Record<string, unknown>) => shopifyGql<T>(query, variables);

const check = (errors: UserError[] | undefined) => {
  if (errors?.length) throw new Error(errors.map((x) => x.message).join("; "));
};

const discountInput = (code: string, percent: number, expertName: string) => ({
  title: `FUYL expert ${expertName} (${code})`,
  customerGets: { value: { percentage: Math.min(100, Math.max(0, percent)) / 100 }, items: { all: true } },
});

async function findByCode(code: string): Promise<string | undefined> {
  const d = await gql<{ codeDiscountNodeByCode: { id: string } | null }>(`query ($code: String!) { codeDiscountNodeByCode(code: $code) { id } }`, { code });
  return d.codeDiscountNodeByCode?.id;
}

async function createCode(code: string, percent: number, expertName: string): Promise<string> {
  const d = await gql<{ discountCodeBasicCreate: { codeDiscountNode: { id: string } | null; userErrors: UserError[] } }>(
    `mutation ($input: DiscountCodeBasicInput!) { discountCodeBasicCreate(basicCodeDiscount: $input) { codeDiscountNode { id } userErrors { field message } } }`,
    {
      input: {
        ...discountInput(code, percent, expertName),
        code,
        startsAt: new Date().toISOString(),
        context: { all: "ALL" },
        combinesWith: { productDiscounts: false, orderDiscounts: false, shippingDiscounts: true },
      },
    },
  );
  const r = d.discountCodeBasicCreate;
  if (r.userErrors?.length) {
    // Already in Shopify (made by hand earlier): take it over instead of failing.
    const existing = r.userErrors.some((x) => /unique|already|taken/i.test(x.message)) ? await findByCode(code) : undefined;
    if (existing) {
      await updateCode(existing, code, percent, expertName);
      return existing;
    }
    check(r.userErrors);
  }
  if (!r.codeDiscountNode) throw new Error("Shopify returned no discount id");
  return r.codeDiscountNode.id;
}

async function updateCode(id: string, code: string, percent: number, expertName: string) {
  const d = await gql<{ discountCodeBasicUpdate: { userErrors: UserError[] } }>(
    `mutation ($id: ID!, $input: DiscountCodeBasicInput!) { discountCodeBasicUpdate(id: $id, basicCodeDiscount: $input) { codeDiscountNode { id } userErrors { field message } } }`,
    { id, input: discountInput(code, percent, expertName) },
  );
  check(d.discountCodeBasicUpdate.userErrors);
}

async function setActive(id: string, active: boolean) {
  const name = active ? "discountCodeActivate" : "discountCodeDeactivate";
  const d = await gql<Record<string, { userErrors: UserError[] }>>(`mutation ($id: ID!) { ${name}(id: $id) { codeDiscountNode { id } userErrors { field message } } }`, { id });
  check(d[name].userErrors);
}

async function deleteCode(id: string) {
  const d = await gql<{ discountCodeDelete: { userErrors: UserError[] } }>(`mutation ($id: ID!) { discountCodeDelete(id: $id) { deletedCodeDiscountId userErrors { field message } } }`, { id });
  check(d.discountCodeDelete.userErrors);
}

/** Before an expert is deleted for good: remove all their codes from Shopify and the portal. */
export async function deleteExpertCodes(expertId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const configured = await shopifyAuto();
  const rows = await DiscountCodeModel.find({ expertId }).lean<{ _id: string; shopifyId?: string }[]>();
  for (const r of rows) {
    try {
      if (configured && r.shopifyId) await deleteCode(r.shopifyId);
      await DiscountCodeModel.deleteOne({ _id: r._id });
    } catch (err) {
      return { ok: false, error: `${r._id}: ${err instanceof Error ? err.message : "Shopify delete failed"}` };
    }
  }
  return { ok: true };
}

type Existing = { _id: string; shopifyId?: string; percent?: number; active?: boolean; attempts?: number };

/** Bring one expert's codes in Shopify in line with the portal. Never throws; returns what happened. */
export async function syncExpertCodes(expertId: string): Promise<{ synced: number; failed: number; configured: boolean; error?: string }> {
  await connectDB();
  const e = await ExpertModel.findById(expertId, { fullName: 1, status: 1, code: 1, extraCodes: 1, commissionPlanId: 1 }).lean<{
    _id: string;
    fullName: string;
    status: string;
    code?: string;
    extraCodes?: string[];
    commissionPlanId?: string;
  }>();
  if (!e) return { synced: 0, failed: 0, configured: await shopifyAuto() };
  const plan = e.commissionPlanId ? await PlanModel.findById(e.commissionPlanId, { customerDiscountPercent: 1 }).lean<{ customerDiscountPercent: number }>() : null;
  const percent = plan?.customerDiscountPercent ?? 0;
  const active = e.status === "active" || e.status === "paused";
  const wanted = e.code ? [e.code, ...(e.extraCodes ?? [])] : [];
  const have = await DiscountCodeModel.find({ expertId }).lean<Existing[]>();
  const configured = await shopifyAuto();
  let synced = 0;
  let failed = 0;
  let lastError: string | undefined;
  const now = new Date();

  for (const code of wanted) {
    const doc = have.find((h) => h._id === code);
    if (!configured) {
      // By hand: a code already ticked off stays ticked off unless its discount changed.
      const done = doc && (doc as { status?: string }).status === "manual" && doc.percent === percent;
      await DiscountCodeModel.updateOne(
        { _id: code },
        { $set: { expertId, percent, active, status: done ? "manual" : "not_configured", updatedAt: now }, $unset: { error: 1 } },
        { upsert: true },
      );
      continue;
    }
    try {
      let id = doc?.shopifyId;
      if (!id && active) id = await createCode(code, percent, e.fullName);
      else if (id && doc?.percent !== percent) await updateCode(id, code, percent, e.fullName);
      if (id && (doc?.active ?? true) !== active) await setActive(id, active);
      await DiscountCodeModel.updateOne(
        { _id: code },
        { $set: { expertId, shopifyId: id, percent, active, status: "synced", attempts: 0, syncedAt: now, updatedAt: now }, $unset: { error: 1 } },
        { upsert: true },
      );
      synced++;
    } catch (err) {
      failed++;
      lastError = err instanceof Error ? err.message : "Shopify sync failed";
      await DiscountCodeModel.updateOne(
        { _id: code },
        { $set: { expertId, percent, active, status: "failed", error: lastError.slice(0, 500), updatedAt: now }, $inc: { attempts: 1 } },
        { upsert: true },
      );
    }
  }

  // Campaign codes FUYL removed: delete them from Shopify too.
  for (const old of have.filter((h) => !wanted.includes(h._id))) {
    try {
      if (configured && old.shopifyId) await deleteCode(old.shopifyId);
      await DiscountCodeModel.deleteOne({ _id: old._id });
    } catch (err) {
      failed++;
      lastError = err instanceof Error ? err.message : "Shopify delete failed";
      await DiscountCodeModel.updateOne({ _id: old._id }, { $set: { status: "failed", error: `Delete: ${lastError}`.slice(0, 500), updatedAt: now }, $inc: { attempts: 1 } });
    }
  }
  // A welcome message held at approval goes out once the main code is live.
  if (synced) {
    const { releaseHeldWelcome } = await import("./welcome");
    await releaseHeldWelcome(expertId).catch((err) => console.error("[welcome]", err));
  }
  return { synced, failed, configured, error: lastError };
}

/** After a plan's client discount changes, or experts move onto it. */
export async function syncPlanCodes(planId: string): Promise<{ experts: number; failed: number }> {
  await connectDB();
  const experts = await ExpertModel.find({ commissionPlanId: planId, code: { $exists: true } }, { _id: 1 }).lean<{ _id: string }[]>();
  let failed = 0;
  for (const x of experts) failed += (await syncExpertCodes(x._id)).failed;
  return { experts: experts.length, failed };
}

/** Cron: retry experts whose codes failed (up to 10 tries each). */
export async function retryFailedCodes(limit = 20): Promise<number> {
  if (!(await shopifyAuto())) return 0;
  await connectDB();
  const ids = await DiscountCodeModel.distinct("expertId", { status: "failed", attempts: { $lt: 10 } });
  for (const id of ids.slice(0, limit)) await syncExpertCodes(String(id));
  return Math.min(ids.length, limit);
}

/** For the admin expert page. */
export async function codeSyncRows(expertId: string): Promise<CodeSyncRow[]> {
  await connectDB();
  const rows = await DiscountCodeModel.find({ expertId }).lean<(Existing & { status: CodeSyncStatus; error?: string; syncedAt?: Date })[]>();
  return rows.map((r) => ({
    code: r._id,
    percent: r.percent ?? 0,
    active: r.active ?? false,
    status: r.status,
    error: r.error,
    syncedAt: r.syncedAt ? new Date(r.syncedAt).toISOString() : undefined,
  }));
}

/** A one-line summary for action messages. */
export function syncMessage(r: { synced: number; failed: number; configured: boolean; error?: string }): string {
  if (!r.configured) return " Create the code in Shopify by hand, then tick it off on the expert's page.";
  if (r.failed) return ` Shopify sync failed (${r.error}); it will retry, or use Sync codes on the expert page.`;
  return r.synced ? " Discount code updated in Shopify." : "";
}

/** The team created this code in Shopify by hand. */
export async function markCodeManual(expertId: string, code: string): Promise<boolean> {
  await connectDB();
  const r = await DiscountCodeModel.updateOne({ _id: code, expertId }, { $set: { status: "manual", syncedAt: new Date(), updatedAt: new Date() } });
  return r.matchedCount > 0;
}
