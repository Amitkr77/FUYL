/**
 * IST helpers. India has no daylight saving, so IST is always UTC+05:30 and
 * plain arithmetic is exact. Every date the portal shows or stores as a
 * calendar day is an IST day.
 */
import type { ClockTime, IsoDate, Weekday } from "./domain/types";

export const IST_OFFSET_MIN = 330;
const MIN = 60_000;
const DAY = 86_400_000;

/** The IST calendar date of an instant. */
export function istDate(instant: Date | number | string): IsoDate {
  const ms = new Date(instant).getTime() + IST_OFFSET_MIN * MIN;
  return new Date(ms).toISOString().slice(0, 10);
}

/** The IST wall-clock time ("HH:MM") of an instant. */
export function istClock(instant: Date | number | string): ClockTime {
  const ms = new Date(instant).getTime() + IST_OFFSET_MIN * MIN;
  return new Date(ms).toISOString().slice(11, 16);
}

/** The instant at which an IST date and wall-clock time occur. */
export function istInstant(date: IsoDate, time: ClockTime): Date {
  const [h, m] = time.split(":").map(Number);
  const base = Date.parse(`${date}T00:00:00Z`);
  return new Date(base + (h * 60 + m - IST_OFFSET_MIN) * MIN);
}

export function weekdayOf(date: IsoDate): Weekday {
  return new Date(`${date}T00:00:00Z`).getUTCDay() as Weekday;
}

export function addDays(date: IsoDate, days: number): IsoDate {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}

export function toMinutes(time: ClockTime): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

export function fromMinutes(total: number): ClockTime {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Inclusive date range check on IsoDate strings (they sort lexically). */
export function inRange(date: IsoDate, from: IsoDate, to: IsoDate): boolean {
  return date >= from && date <= to;
}
