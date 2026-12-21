import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("./db", () => ({ connectDB: async () => {} }));
vi.mock("./models", () => ({}));
vi.mock("./messaging", () => ({}));
vi.mock("./consultations", () => ({}));
vi.mock("./shopify-discounts", () => ({}));
vi.mock("./audit", () => ({}));
const { remindersDue } = await import("./cron");

const ist = (date: string, time: string) => new Date(`${date}T${time}:00+05:30`);

describe("remindersDue", () => {
  const call = (date: string, time: string, extra = {}) => ({ slotStart: ist(date, time).toISOString(), confirmedAt: ist("2026-12-01", "10:00").toISOString(), ...extra });

  it("sends the day-before reminder only for tomorrow's calls, from 9 am", () => {
    expect(remindersDue(call("2026-12-22", "18:00"), ist("2026-12-21", "08:55"))).toEqual([]);
    expect(remindersDue(call("2026-12-22", "18:00"), ist("2026-12-21", "09:00"))).toEqual(["24h"]);
    // A once-a-day 9 am run still reminds calls later the next day (more than 24 hours away).
    expect(remindersDue(call("2026-12-22", "20:00"), ist("2026-12-21", "09:00"))).toEqual(["24h"]);
  });

  it("never says 'tomorrow' for a call later today", () => {
    expect(remindersDue(call("2026-12-21", "18:00"), ist("2026-12-21", "10:00"))).toEqual([]);
  });

  it("skips the day-before reminder right after confirmation", () => {
    const fresh = call("2026-12-22", "18:00", { confirmedAt: ist("2026-12-21", "10:00").toISOString() });
    expect(remindersDue(fresh, ist("2026-12-21", "11:00"))).toEqual([]);
  });

  it("sends the 1-hour reminder and a late outcome prompt once", () => {
    expect(remindersDue(call("2026-12-21", "18:00"), ist("2026-12-21", "17:10"))).toEqual(["1h"]);
    expect(remindersDue(call("2026-12-21", "06:00"), ist("2026-12-22", "09:00"))).toEqual(["outcome"]);
    expect(remindersDue(call("2026-12-21", "06:00", { remindersSent: ["outcome"] }), ist("2026-12-22", "09:00"))).toEqual([]);
    expect(remindersDue(call("2026-12-19", "06:00"), ist("2026-12-22", "09:00"))).toEqual([]);
  });
});
