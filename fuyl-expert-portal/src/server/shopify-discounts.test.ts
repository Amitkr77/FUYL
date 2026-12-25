import { beforeEach, describe, expect, it, vi } from "vitest";

/* In-memory stand-ins for the three collections the sync touches. */
const db = vi.hoisted(() => ({
  experts: new Map<string, Record<string, unknown>>(),
  plans: new Map<string, Record<string, unknown>>(),
  codes: new Map<string, Record<string, unknown>>(),
  configured: true,
  auto: true,
}));

vi.mock("server-only", () => ({}));
vi.mock("./db", () => ({ connectDB: async () => {} }));
vi.mock("./env", () => ({
  env: () => (db.configured ? { SHOPIFY_STORE_DOMAIN: "fuyl-test.myshopify.com", SHOPIFY_ADMIN_TOKEN: "shpat_test", SHOPIFY_API_VERSION: "2026-10" } : { SHOPIFY_API_VERSION: "2026-10" }),
}));
const released = vi.hoisted(() => ({ ids: [] as string[] }));
vi.mock("./welcome", () => ({ releaseHeldWelcome: async (id: string) => void released.ids.push(id) }));
vi.mock("./settings", () => ({ loadSettings: async () => ({ shopifyAutoCodes: db.auto }) }));
vi.mock("./models", () => {
  const lean = <T>(v: T) => ({ lean: async () => v });
  return {
    ExpertModel: {
      findById: (id: string) => lean(db.experts.get(id) ?? null),
      find: (q: { commissionPlanId: string }) => lean([...db.experts.values()].filter((e) => e.commissionPlanId === q.commissionPlanId && e.code)),
    },
    PlanModel: { findById: (id: string) => lean(db.plans.get(id) ?? null) },
    DiscountCodeModel: {
      find: (q: { expertId: string }) => lean([...db.codes.values()].filter((c) => c.expertId === q.expertId)),
      distinct: async () => [],
      updateOne: async (q: { _id: string }, u: { $set?: Record<string, unknown>; $unset?: Record<string, 1>; $inc?: Record<string, number> }) => {
        const doc = { ...(db.codes.get(q._id) ?? { _id: q._id }), ...u.$set };
        for (const k of Object.keys(u.$unset ?? {})) delete doc[k];
        for (const [k, n] of Object.entries(u.$inc ?? {})) doc[k] = ((doc[k] as number) ?? 0) + n;
        db.codes.set(q._id, doc);
      },
      deleteOne: async (q: { _id: string }) => void db.codes.delete(q._id),
    },
  };
});

const { syncExpertCodes, syncMessage } = await import("./shopify-discounts");

/* A fake Shopify Admin GraphQL endpoint that records each call. */
let calls: { op: string; variables: Record<string, unknown> }[] = [];
let reply: (op: string) => unknown;
const okFor = (op: string) => {
  if (op === "discountCodeBasicCreate") return { discountCodeBasicCreate: { codeDiscountNode: { id: "gid://shopify/DiscountCodeNode/1" }, userErrors: [] } };
  return { [op]: { codeDiscountNode: { id: "gid://shopify/DiscountCodeNode/1" }, deletedCodeDiscountId: "x", userErrors: [] } };
};

beforeEach(() => {
  db.experts.clear();
  db.plans.clear();
  db.codes.clear();
  db.configured = true;
  db.auto = true;
  calls = [];
  released.ids = [];
  reply = okFor;
  db.plans.set("plan_diet", { _id: "plan_diet", customerDiscountPercent: 10 });
  db.experts.set("exp_1", { _id: "exp_1", fullName: "Ananya Rao", status: "active", code: "ANANYA10", extraCodes: [], commissionPlanId: "plan_diet" });
  vi.stubGlobal("fetch", async (url: string, init: { body: string; headers: Record<string, string> }) => {
    expect(url).toBe("https://fuyl-test.myshopify.com/admin/api/2026-10/graphql.json");
    expect(init.headers["X-Shopify-Access-Token"]).toBe("shpat_test");
    const { query, variables } = JSON.parse(init.body) as { query: string; variables: Record<string, unknown> };
    const op = /\{\s*(\w+)\(/.exec(query)![1];
    calls.push({ op, variables });
    return new Response(JSON.stringify({ data: reply(op) }), { status: 200 });
  });
});

describe("syncExpertCodes", () => {
  it("creates an approved expert's code at the plan's discount", async () => {
    const r = await syncExpertCodes("exp_1");
    expect(r).toMatchObject({ synced: 1, failed: 0, configured: true });
    expect(calls.map((c) => c.op)).toEqual(["discountCodeBasicCreate"]);
    const input = calls[0].variables.input as { code: string; customerGets: { value: { percentage: number } } };
    expect(input.code).toBe("ANANYA10");
    expect(input.customerGets.value.percentage).toBe(0.1);
    expect(db.codes.get("ANANYA10")).toMatchObject({ status: "synced", shopifyId: "gid://shopify/DiscountCodeNode/1", percent: 10, active: true });
  });

  it("does nothing in Shopify when the code is already up to date", async () => {
    await syncExpertCodes("exp_1");
    calls = [];
    await syncExpertCodes("exp_1");
    expect(calls).toEqual([]);
  });

  it("updates the percentage when the plan changes and turns the code off on suspension", async () => {
    await syncExpertCodes("exp_1");
    calls = [];
    db.plans.set("plan_diet", { _id: "plan_diet", customerDiscountPercent: 15 });
    db.experts.set("exp_1", { ...db.experts.get("exp_1"), status: "suspended" });
    await syncExpertCodes("exp_1");
    expect(calls.map((c) => c.op)).toEqual(["discountCodeBasicUpdate", "discountCodeDeactivate"]);
    expect(db.codes.get("ANANYA10")).toMatchObject({ percent: 15, active: false, status: "synced" });
  });

  it("deletes a removed campaign code", async () => {
    db.experts.set("exp_1", { ...db.experts.get("exp_1"), extraCodes: ["ANANYAYOGA"] });
    await syncExpertCodes("exp_1");
    db.experts.set("exp_1", { ...db.experts.get("exp_1"), extraCodes: [] });
    calls = [];
    await syncExpertCodes("exp_1");
    expect(calls.map((c) => c.op)).toEqual(["discountCodeDelete"]);
    expect(db.codes.has("ANANYAYOGA")).toBe(false);
  });

  it("takes over a code that already exists in Shopify", async () => {
    reply = (op) =>
      op === "discountCodeBasicCreate"
        ? { discountCodeBasicCreate: { codeDiscountNode: null, userErrors: [{ field: ["code"], message: "Code must be unique." }] } }
        : op === "codeDiscountNodeByCode"
          ? { codeDiscountNodeByCode: { id: "gid://shopify/DiscountCodeNode/99" } }
          : okFor(op);
    const r = await syncExpertCodes("exp_1");
    expect(r.failed).toBe(0);
    expect(calls.map((c) => c.op)).toEqual(["discountCodeBasicCreate", "codeDiscountNodeByCode", "discountCodeBasicUpdate"]);
    expect(db.codes.get("ANANYA10")?.shopifyId).toBe("gid://shopify/DiscountCodeNode/99");
  });

  it("releases a held welcome message once the code is created, not when it fails", async () => {
    db.experts.set("exp_w", { _id: "exp_w", fullName: "Asha Rao", status: "active", code: "FENRASHA10", commissionPlanId: "plan_diet" });
    reply = () => ({ discountCodeBasicCreate: { codeDiscountNode: null, userErrors: [{ message: "Access denied" }] } });
    await syncExpertCodes("exp_w");
    expect(released.ids).toEqual([]);
    reply = okFor;
    await syncExpertCodes("exp_w");
    expect(released.ids).toEqual(["exp_w"]);
  });
  it("records a failure for the cron retry and says so", async () => {
    reply = () => ({ discountCodeBasicCreate: { codeDiscountNode: null, userErrors: [{ field: ["percentage"], message: "Value is invalid" }] } });
    const r = await syncExpertCodes("exp_1");
    expect(r).toMatchObject({ synced: 0, failed: 1, error: "Value is invalid" });
    expect(db.codes.get("ANANYA10")).toMatchObject({ status: "failed", attempts: 1 });
    expect(syncMessage(r)).toContain("it will retry");
  });

  it("only records the code when Shopify isn't connected", async () => {
    db.configured = false;
    const r = await syncExpertCodes("exp_1");
    expect(calls).toEqual([]);
    expect(db.codes.get("ANANYA10")?.status).toBe("not_configured");
    expect(syncMessage(r)).toContain("by hand");
  });

  it("leaves Shopify alone when automatic codes are off in Settings, and keeps a code the team ticked off", async () => {
    db.auto = false;
    await syncExpertCodes("exp_1");
    expect(calls).toEqual([]);
    expect(db.codes.get("ANANYA10")?.status).toBe("not_configured");
    db.codes.set("ANANYA10", { ...db.codes.get("ANANYA10"), status: "manual" });
    await syncExpertCodes("exp_1");
    expect(db.codes.get("ANANYA10")?.status).toBe("manual");
    // A new discount needs the code changed in Shopify again.
    db.plans.set("plan_diet", { _id: "plan_diet", customerDiscountPercent: 15 });
    await syncExpertCodes("exp_1");
    expect(db.codes.get("ANANYA10")?.status).toBe("not_configured");
  });
});
