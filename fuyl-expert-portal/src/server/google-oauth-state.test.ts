import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("./env", () => ({ env: () => ({ SESSION_SECRET: "test-secret-that-is-long-enough-for-hmac-0123456789" }) }));
const { newState, readState } = await import("./google-oauth-state");

describe("Google connect state", () => {
  it("returns the admin who started the flow when the cookie matches Google's state", () => {
    const { nonce, cookie } = newState("adm_riya");
    expect(readState(cookie, nonce)).toBe("adm_riya");
  });
  it("rejects a mismatched state, a missing cookie or a forged admin id", () => {
    const { nonce, cookie } = newState("adm_arun");
    expect(readState(cookie, "other")).toBeNull();
    expect(readState(undefined, nonce)).toBeNull();
    const [n, , sig] = cookie.split(".");
    expect(readState(`${n}.adm_riya.${sig}`, nonce)).toBeNull();
  });
});
