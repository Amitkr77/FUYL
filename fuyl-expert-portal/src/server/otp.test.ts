import { beforeEach, describe, expect, it, vi } from "vitest";

const store = new Map<string, Record<string, unknown>>();
let demo = false;
let delivery: { status: string; error?: string } = { status: "sent" };

vi.mock("server-only", () => ({}));
vi.mock("./db", () => ({ connectDB: async () => {} }));
vi.mock("./env", () => ({ showCodes: () => demo }));
vi.mock("./crypto", () => ({ otpCode: () => "123456", hmac: (s: string) => `h:${s}`, safeEqualHex: (a: string, b: string) => a === b }));
vi.mock("./rate-limit", () => ({ rateLimitShared: async () => ({ ok: true }) }));
vi.mock("./notify", () => ({ sendOtpMessage: async () => delivery }));
vi.mock("./models", () => ({
  OtpModel: {
    findById: (id: string) => ({ lean: async () => store.get(id) ?? null }),
    updateOne: async (q: { _id: string }, u: { $set: Record<string, unknown> }) => void store.set(q._id, { ...store.get(q._id), ...u.$set }),
    deleteOne: async (q: { _id: string }) => void store.delete(q._id),
  },
}));

const { issueOtp } = await import("./otp");

describe("issueOtp when WhatsApp can't deliver", () => {
  beforeEach(() => {
    store.clear();
    delivery = { status: "failed", error: "Recipient not on WhatsApp" };
  });

  it("in production, fails and forgets the code", async () => {
    demo = false;
    const r = await issueOtp("login", "+919876500001", "1.1.1.1");
    expect(r.ok).toBe(false);
    expect(store.size).toBe(0);
  });

  it("in development or the demo, keeps the code and shows it on screen", async () => {
    demo = true;
    const r = await issueOtp("login", "+919876500001", "1.1.1.1");
    expect(r).toEqual({ ok: true, devCode: "123456", undelivered: true });
    expect(store.size).toBe(1);
  });

  it("in development or the demo, also shows a code WhatsApp accepted (it may still fail later)", async () => {
    demo = true;
    delivery = { status: "sent" };
    const r = await issueOtp("login", "+919876500002", "1.1.1.1");
    expect(r).toEqual({ ok: true, devCode: "123456" });
  });

  it("in production, never shows the code", async () => {
    demo = false;
    delivery = { status: "sent" };
    const r = await issueOtp("login", "+919876500003", "1.1.1.1");
    expect(r).toEqual({ ok: true, devCode: undefined });
  });
});
