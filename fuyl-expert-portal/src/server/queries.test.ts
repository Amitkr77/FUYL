import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("./db", () => ({ connectDB: async () => {} }));
vi.mock("./session", () => ({}));
vi.mock("./email-verify", () => ({}));
vi.mock("./env", () => ({ env: () => ({ STORE_URL: "https://store.example/" }), productLink: (slug: string) => `https://store.example/products/fuyl-complete?ref=${slug}` }));

// What the mocked collections return, set per test.
const db = vi.hoisted(() => ({
  fy: [] as { gross: number; tds: number }[],
  open: null as { net: number; status: string } | null,
  agreement: { _id: "v2" } as { _id: string } | null,
  payout: { payout: { method: "upi" } } as Record<string, unknown> | null,
}));
const lean = <T,>(get: () => T) => ({ lean: async () => get(), sort: () => ({ lean: async () => get() }), select: () => ({ lean: async () => get() }) });
vi.mock("./models", () => ({
  PayoutModel: { aggregate: async () => db.fy, findOne: () => lean(() => db.open) },
  AgreementModel: { findOne: () => lean(() => db.agreement) },
  ExpertModel: { findById: () => lean(() => db.payout) },
}));
vi.mock("./settings", () => ({ getSettings: async () => ({ tdsPercent: 2, tdsThreshold: 20000, payoutDay: 7, holdDays: 7 }) }));

const { leadPool, refLink, wallet } = await import("./queries");

const hours = { weekly: { mon: [{ start: "10:00", end: "12:00" }] }, overrides: [] };
const base = { status: "active", profession: "nutritionist", consultationsOptIn: true, availability: { acceptingConsultations: true, ...hours } } as never;

describe("leadPool", () => {
  const pool = (over: Record<string, unknown>) => leadPool({ ...(base as object), ...over } as never);

  it("is in the pool only when every POOL_FILTER condition holds and hours are open", () => {
    expect(pool({})).toEqual({ inPool: true, consulting: true, reason: undefined });
  });

  it("explains each reason an expert gets no leads", () => {
    expect(pool({ profession: "gym_trainer" })).toMatchObject({ inPool: false, consulting: false });
    expect(pool({ status: "paused" }).reason).toMatch(/paused/);
    expect(pool({ status: "pending" }).reason).toMatch(/isn't active/);
    expect(pool({ consultationsOptIn: false }).reason).toMatch(/Edit profile/);
    expect(pool({ availability: { acceptingConsultations: false, ...hours } }).reason).toMatch(/turned off/);
    expect(pool({ availability: { acceptingConsultations: true, weekly: {}, overrides: [] } }).reason).toMatch(/hours/);
  });

  it("counts extra hours on a single date as open hours", () => {
    const availability = { acceptingConsultations: true, weekly: {}, overrides: [{ kind: "extra", windows: [{ start: "10:00", end: "11:00" }] }] };
    expect(pool({ availability }).inPool).toBe(true);
  });
});

describe("refLink", () => {
  it("is the expert's product-page link", () => {
    expect(refLink("ananya")).toBe("https://store.example/products/fuyl-complete?ref=ananya");
  });
});

describe("wallet", () => {
  const expert = { id: "e1", agreementVersion: "v2" } as never;
  const plan = { id: "p1", name: "Nutritionist", minPayout: 500 } as never;
  const now = new Date("2026-12-21T10:00:00+05:30");
  const order = (commission: number, extra: Record<string, unknown> = {}) => ({ commission, status: "approved", state: "delivered", ...extra }) as never;

  beforeEach(() => {
    db.fy = [];
    db.open = null;
    db.agreement = { _id: "v2" };
    db.payout = { payout: { method: "upi" } };
  });

  it("leaves out orders already reserved by a payout batch", async () => {
    const w = await wallet(expert, plan, [order(1000), order(400, { payoutId: "b1" })], now);
    expect(w.approved).toBe(1000);
    expect(w.approvedCount).toBe(1);
    expect(w.nextPayout).toEqual({ gross: 1000, tds: 0, net: 1000 });
  });

  it("takes returns on paid orders off the next payout", async () => {
    const w = await wallet(expert, plan, [order(1000), order(300, { status: "reversed", state: "returned", paidOutIn: "b0" })], now);
    expect(w.clawback).toBe(300);
    expect(w.nextPayout.gross).toBe(700);
  });

  it("applies TDS on the whole year once commission passes the threshold", async () => {
    db.fy = [{ gross: 19500, tds: 0 }];
    const w = await wallet(expert, plan, [order(1000)], now);
    expect(w.nextPayout).toEqual({ gross: 1000, tds: 410, net: 590 });
  });

  it("holds the payout and says why", async () => {
    expect((await wallet(expert, plan, [order(100)], now)).hold).toMatch(/minimum/);
    db.payout = {};
    expect((await wallet(expert, plan, [order(1000)], now)).hold).toMatch(/payout details/);
    db.agreement = { _id: "v3" };
    const held = await wallet(expert, plan, [order(1000)], now);
    expect(held.hold).toMatch(/agreement/);
    expect(held.nextPayout.net).toBe(0);
  });

  it("shows a payout already in the open batch", async () => {
    db.open = { net: 2500, status: "approved" };
    expect((await wallet(expert, plan, [], now)).inBatch).toEqual({ net: 2500, status: "approved" });
  });
});
