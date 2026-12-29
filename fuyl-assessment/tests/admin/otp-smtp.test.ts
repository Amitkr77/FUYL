import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fromAddress } from "@/lib/email";

/** Sign-in codes when email isn't set up, and the sender address. */

const original = { ...process.env };
const base = { MONGODB_URI: "mongodb://x", SESSION_SECRET: "s".repeat(40) };

describe("requestOtp without SMTP", () => {
  const connectDB = vi.fn();
  beforeEach(() => {
    vi.resetModules();
    vi.doMock("@/lib/db", () => ({ connectDB }));
    connectDB.mockClear();
  });
  afterEach(() => {
    process.env = { ...original };
    vi.doUnmock("@/lib/db");
  });

  it("says email isn't set up (to everyone) instead of claiming a code was sent", async () => {
    process.env = { ...original, ...base, NODE_ENV: "production", SMTP_HOST: "" };
    const { requestOtp } = await import("@/lib/admin/otp");
    const r = await requestOtp("anyone@example.com");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/aren't set up/);
    // Answered before any account lookup, so it reveals nothing about who has access.
    expect(connectDB).not.toHaveBeenCalled();
  });
});

describe("fromAddress", () => {
  it("uses EMAIL_FROM, then SMTP_FROM, then the SMTP login, and names bare addresses FUYL", () => {
    expect(fromAddress({ EMAIL_FROM: "FUYL Team <team@fuyl.in>", SMTP_FROM: "admin@fuyl.in", SMTP_USER: "admin@fuyl.in" })).toBe("FUYL Team <team@fuyl.in>");
    expect(fromAddress({ EMAIL_FROM: undefined, SMTP_FROM: "admin@fuyl.in", SMTP_USER: "x@fuyl.in" })).toBe("FUYL <admin@fuyl.in>");
    expect(fromAddress({ EMAIL_FROM: undefined, SMTP_FROM: undefined, SMTP_USER: "admin@fuyl.in" })).toBe("FUYL <admin@fuyl.in>");
    expect(fromAddress({ EMAIL_FROM: undefined, SMTP_FROM: undefined, SMTP_USER: undefined })).toBe("FUYL <hello@fuyl.in>");
  });
});
