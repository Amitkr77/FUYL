import { describe, expect, it } from "vitest";
import { isUrgent, supportRef } from "./support";

describe("isUrgent", () => {
  const now = new Date("2026-12-21T10:00:00Z");
  const at = (minutes: number) => new Date(now.getTime() + minutes * 60_000);
  it("flags joining problems around the call time", () => {
    expect(isUrgent("cant_join", at(-10), now)).toBe(true);
    expect(isUrgent("expert_no_show", at(-5 * 60), now)).toBe(true);
    expect(isUrgent("cant_join", at(45), now)).toBe(true);
  });
  it("doesn't flag calls long before or after", () => {
    expect(isUrgent("cant_join", at(3 * 60), now)).toBe(false);
    expect(isUrgent("expert_no_show", at(-2 * 24 * 60), now)).toBe(false);
  });
  it("flags joining problems with no booking linked", () => {
    expect(isUrgent("cant_join", undefined, now)).toBe(true);
  });
  it("never flags other topics", () => {
    expect(isUrgent("change_time", at(0), now)).toBe(false);
    expect(isUrgent("other", undefined, now)).toBe(false);
  });
});

describe("supportRef", () => {
  it("is FUYL- and six unambiguous characters", () => {
    const ref = supportRef(new Uint8Array([0, 1, 2, 3, 250, 255]));
    expect(ref).toMatch(/^FUYL-[A-HJ-NP-Z2-9]{6}$/);
  });
});
