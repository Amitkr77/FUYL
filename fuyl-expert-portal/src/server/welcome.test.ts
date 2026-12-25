import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  experts: new Map<string, Record<string, unknown>>(),
  codes: new Map<string, Record<string, unknown>>(),
  sent: [] as { id: string; to: unknown; v: Record<string, unknown> }[],
}));

vi.mock("server-only", () => ({}));
vi.mock("./db", () => ({ connectDB: async () => {} }));
vi.mock("./env", () => ({ env: () => ({ APP_URL: "https://portal.test" }), shareLink: (code: string) => `https://fuyl.in/discount/${code}` }));
vi.mock("./messaging", () => ({ notify: async (id: string, to: unknown, v: Record<string, unknown>) => void db.sent.push({ id, to, v }) }));
vi.mock("./models", () => {
  const lean = <T>(v: T) => ({ lean: async () => v });
  const match = (e: Record<string, unknown>, q: Record<string, unknown>) =>
    Object.entries(q).every(([k, want]) => (want && typeof want === "object" && "$exists" in want ? (k in e && e[k] !== undefined) === (want as { $exists: boolean }).$exists : e[k] === want));
  return {
    ExpertModel: {
      findById: (id: string) => lean(db.experts.get(id) ?? null),
      findOne: (q: Record<string, unknown>) => lean([...db.experts.values()].find((e) => match(e, q)) ?? null),
      updateOne: async (q: Record<string, unknown>, u: { $set?: Record<string, unknown>; $unset?: Record<string, 1> }) => {
        const e = [...db.experts.values()].find((x) => match(x, q));
        if (!e) return { modifiedCount: 0 };
        Object.assign(e, u.$set);
        for (const k of Object.keys(u.$unset ?? {})) delete e[k];
        return { modifiedCount: 1 };
      },
    },
    PlanModel: { findById: () => lean({ name: "FUYL Standard (Asha)", customerDiscountPercent: 10 }) },
    DiscountCodeModel: { findById: (id: string) => lean(db.codes.get(id) ?? null) },
  };
});

const { welcomeOrHold, releaseHeldWelcome } = await import("./welcome");

beforeEach(() => {
  db.experts.clear();
  db.codes.clear();
  db.sent = [];
  db.experts.set("exp_a", { _id: "exp_a", fullName: "Asha Rao", phone: "+919000000001", email: "a@example.com", status: "active", code: "FENRASHA10", commissionPlanId: "plan_a" });
});

describe("welcome message", () => {
  it("is sent at approval when the code is live in Shopify", async () => {
    db.codes.set("FENRASHA10", { status: "synced" });
    expect(await welcomeOrHold("exp_a")).toBe(true);
    expect(db.sent.map((s) => s.id)).toEqual(["expert.welcome.whatsapp", "expert.welcome.email"]);
    expect(db.sent[0].v).toMatchObject({ name: "Asha", code: "FENRASHA10", link: "fuyl.in/discount/FENRASHA10", discount: 10 });
    expect(db.experts.get("exp_a")!.welcomeHeldAt).toBeUndefined();
  });

  it("is held when the code failed in Shopify, then sent once when it's live", async () => {
    db.codes.set("FENRASHA10", { status: "failed" });
    expect(await welcomeOrHold("exp_a")).toBe(false);
    expect(db.sent).toEqual([]);
    expect(db.experts.get("exp_a")!.welcomeHeldAt).toBeInstanceOf(Date);

    expect(await releaseHeldWelcome("exp_a")).toBe(false); // still failing
    db.codes.set("FENRASHA10", { status: "synced" });
    expect(await releaseHeldWelcome("exp_a")).toBe(true);
    expect(await releaseHeldWelcome("exp_a")).toBe(false); // only once
    expect(db.sent).toHaveLength(2);
    expect(db.experts.get("exp_a")!.welcomeHeldAt).toBeUndefined();
  });

  it("counts a code the team created by hand as live", async () => {
    db.codes.set("FENRASHA10", { status: "not_configured" });
    await welcomeOrHold("exp_a");
    db.codes.set("FENRASHA10", { status: "manual" });
    expect(await releaseHeldWelcome("exp_a")).toBe(true);
  });

  it("does nothing for experts with no held welcome, or who were suspended meanwhile", async () => {
    db.codes.set("FENRASHA10", { status: "synced" });
    expect(await releaseHeldWelcome("exp_a")).toBe(false);
    db.experts.get("exp_a")!.welcomeHeldAt = new Date();
    db.experts.get("exp_a")!.status = "suspended";
    expect(await releaseHeldWelcome("exp_a")).toBe(false);
    expect(db.sent).toEqual([]);
  });
});
