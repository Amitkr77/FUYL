import { describe, expect, it } from "vitest";
import type { Availability, ConsultationRequest } from "./domain/types";
import { clashes, cutWindows, expertCanTake, openSlotsForExpert, pooledSlots, scheduledSlots, slotBoard } from "./slots";
import { istInstant } from "./time";

const empty = { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };

function av(partial: Partial<Availability> = {}): Availability {
  return {
    acceptingConsultations: true,
    weekly: { ...empty, 1: [{ start: "10:00", end: "13:00" }, { start: "17:00", end: "19:00" }] },
    overrides: [],
    rules: { slotMinutes: 20, bufferMinutes: 10, maxPerDay: 6, minNoticeHours: 12, horizonDays: 14 },
    ...partial,
  };
}

// Monday 21 Dec 2026; "now" is the previous Friday evening IST.
const MON = "2026-12-21";
const NOW = istInstant("2026-12-18", "18:00");

describe("cutWindows", () => {
  it("cuts 20-minute slots every 30 minutes with a 10-minute buffer", () => {
    expect(cutWindows([{ start: "10:00", end: "13:00" }], 20, 10)).toEqual([
      "10:00", "10:30", "11:00", "11:30", "12:00", "12:30",
    ]);
  });

  it("cuts back-to-back slots with no buffer", () => {
    expect(cutWindows([{ start: "10:00", end: "11:00" }], 20, 0)).toEqual(["10:00", "10:20", "10:40"]);
  });

  it("drops a slot that would run past the window", () => {
    expect(cutWindows([{ start: "10:00", end: "10:45" }], 20, 10)).toEqual(["10:00"]);
  });
});

describe("scheduledSlots", () => {
  it("matches the Monday board in the design", () => {
    expect(scheduledSlots(av(), MON)).toEqual([
      "10:00", "10:30", "11:00", "11:30", "12:00", "12:30", "17:00", "17:30", "18:00", "18:30",
    ]);
  });

  it("removes a blocked date", () => {
    const a = av({ overrides: [{ id: "o", from: "2026-12-20", to: "2026-12-22", kind: "blocked" }] });
    expect(scheduledSlots(a, MON)).toEqual([]);
  });

  it("adds extra hours on a date", () => {
    const a = av({ overrides: [{ id: "o", from: "2026-12-27", to: "2026-12-27", kind: "extra", windows: [{ start: "10:00", end: "11:00" }] }] });
    expect(scheduledSlots(a, "2026-12-27")).toEqual(["10:00", "10:30"]);
  });
});

function req(time: string, status: ConsultationRequest["status"], expertId?: string): ConsultationRequest {
  return {
    id: time,
    visitor: { name: "V", email: "v@x", phone: "1", gender: "female", goals: [], language: "English" },
    slotStart: istInstant(MON, time).toISOString(),
    mode: "video",
    expertId,
    status,
    createdAt: NOW.toISOString(),
  };
}

describe("openSlotsForExpert", () => {
  it("hides booked slots, keeps cancelled ones open", () => {
    const open = openSlotsForExpert(av(), MON, [req("10:30", "confirmed"), req("11:00", "cancelled")], NOW);
    expect(open).not.toContain("10:30");
    expect(open).toContain("11:00");
  });

  it("respects minimum notice", () => {
    const now = istInstant(MON, "00:00");
    expect(openSlotsForExpert(av(), MON, [], now)).toEqual(["12:00", "12:30", "17:00", "17:30", "18:00", "18:30"]);
  });

  it("closes the day once max per day is reached", () => {
    const a = av({ rules: { ...av().rules, maxPerDay: 1 } });
    expect(openSlotsForExpert(a, MON, [req("17:00", "confirmed")], NOW)).toEqual([]);
  });

  it("returns nothing beyond the booking horizon or when not accepting", () => {
    expect(openSlotsForExpert(av({ rules: { ...av().rules, horizonDays: 1 } }), MON, [], NOW)).toEqual([]);
    expect(openSlotsForExpert(av({ acceptingConsultations: false }), MON, [], NOW)).toEqual([]);
  });
});

describe("pooledSlots", () => {
  it("unions experts and lets a held request use one expert's capacity", () => {
    const experts = [
      { id: "a", availability: av() },
      { id: "b", availability: av({ weekly: { ...empty, 1: [{ start: "10:00", end: "11:00" }] } }) },
    ];
    const held = req("10:00", "requested");
    const pool = pooledSlots(experts, [held], MON, NOW);
    expect(pool.find((s) => s.time === "10:00")?.capacity).toBe(1);
    expect(pool.find((s) => s.time === "10:30")?.capacity).toBe(2);
    expect(pool.find((s) => s.time === "17:00")?.capacity).toBe(1);
  });

  it("drops a slot when every expert there is taken", () => {
    const pool = pooledSlots([{ id: "a", availability: av() }], [req("12:00", "requested")], MON, NOW);
    expect(pool.map((s) => s.time)).not.toContain("12:00");
  });
});

describe("slotBoard", () => {
  it("marks held and confirmed slots", () => {
    const board = slotBoard(av(), MON, [req("10:30", "confirmed", "a"), req("11:30", "requested", "a")]);
    expect(board.find((s) => s.time === "10:30")?.state).toBe("confirmed");
    expect(board.find((s) => s.time === "11:30")?.state).toBe("held");
    expect(board.find((s) => s.time === "10:00")?.state).toBe("open");
  });
});

describe("expertCanTake", () => {
  const at = (t: string) => istInstant(MON, t).toISOString();
  it("ignores notice and booking horizon, so FUYL can place a call any time it's in the schedule", () => {
    // "now" is far in the past: the horizon and notice rules would hide every slot from visitors.
    expect(expertCanTake(av({ rules: { ...av().rules, horizonDays: 1, minNoticeHours: 1000 } }), at("10:30"), [])).toBe(true);
  });
  it("refuses times outside the schedule or clashing with another call", () => {
    expect(expertCanTake(av(), at("14:00"), [])).toBe(false);
    expect(expertCanTake(av(), at("10:30"), [req("10:30", "confirmed")])).toBe(false);
    expect(expertCanTake(av(), at("10:30"), [req("10:30", "cancelled")])).toBe(true);
  });
  it("treats a new time waiting for the visitor's answer as taken, and its old time as free", () => {
    const pending = { ...req("10:00", "rescheduled"), proposedSlotStart: at("12:00") };
    expect(expertCanTake(av(), at("12:00"), [pending])).toBe(false);
    expect(expertCanTake(av(), at("10:00"), [pending])).toBe(true);
    expect(openSlotsForExpert(av(), MON, [pending], NOW)).not.toContain("12:00");
  });
  it("a released hold no longer blocks the slot, but clashes() still sees confirmed calls", () => {
    const released = { ...req("10:30", "requested"), holdReleasedAt: NOW.toISOString() };
    expect(expertCanTake(av(), at("10:30"), [released])).toBe(true);
    expect(clashes(av(), at("10:40"), [req("10:30", "confirmed")])).toBe(true);
    expect(clashes(av(), at("11:00"), [req("10:30", "confirmed")])).toBe(false);
  });
});
