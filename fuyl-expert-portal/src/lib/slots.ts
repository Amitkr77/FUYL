/**
 * Free Consultation slot engine (spec Module 3, "Expert availability").
 *
 * - Each weekday window is cut into 20-minute slots; the buffer is the gap
 *   between consecutive calls, so a new slot starts every slot+buffer minutes.
 * - A blocked date override removes the day; an extra-hours override adds
 *   windows on top of the weekly schedule.
 * - Limits: minimum notice, how far ahead visitors can book, max per day.
 * - Visitors see the union of every consultation expert's open slots; a
 *   held (still unassigned) request uses up one expert's capacity there.
 */
import type {
  Availability,
  ClockTime,
  ConsultationRequest,
  ConsultationStatus,
  IsoDate,
  TimeWindow,
} from "./domain/types";
import { addDays, fromMinutes, inRange, istDate, istInstant, toMinutes, weekdayOf } from "./time";

/** Statuses that occupy a slot on someone's calendar. */
export const OCCUPYING: ReadonlySet<ConsultationStatus> = new Set([
  "requested",
  "confirmed",
  "rescheduled",
  "reassigned",
  "completed",
  "no_show",
]);

/**
 * Whether a request blocks its slot. A request whose hold time passed
 * unconfirmed is released, and one waiting on the visitor to accept a new
 * time no longer holds the old one.
 */
export function occupies(r: Pick<ConsultationRequest, "status" | "holdReleasedAt">): boolean {
  return OCCUPYING.has(r.status) && r.status !== "rescheduled" && !r.holdReleasedAt;
}

type Booking = Pick<ConsultationRequest, "slotStart" | "status"> & Partial<Pick<ConsultationRequest, "holdReleasedAt" | "proposedSlotStart">>;

/**
 * The instant a request keeps busy on its expert's calendar, if any. A request
 * waiting on the visitor to accept a new time keeps the proposed time busy, so
 * nobody else is booked into it meanwhile.
 */
export function occupiedStart(b: Booking): string | null {
  if (b.status === "rescheduled") return b.proposedSlotStart ?? null;
  return occupies(b) ? b.slotStart : null;
}

export function windowsFor(av: Availability, date: IsoDate): TimeWindow[] {
  const overrides = av.overrides.filter((o) => inRange(date, o.from, o.to));
  if (overrides.some((o) => o.kind === "blocked")) return [];
  const extra = overrides.flatMap((o) => (o.kind === "extra" ? o.windows : []));
  return [...av.weekly[weekdayOf(date)], ...extra];
}

/** Cut windows into slot start times, de-duplicated and sorted. */
export function cutWindows(windows: TimeWindow[], slotMinutes: number, bufferMinutes: number): ClockTime[] {
  const step = slotMinutes + bufferMinutes;
  const starts = new Set<number>();
  for (const w of windows) {
    const end = toMinutes(w.end);
    for (let t = toMinutes(w.start); t + slotMinutes <= end; t += step) starts.add(t);
  }
  return [...starts].sort((a, b) => a - b).map(fromMinutes);
}

/** Every slot the schedule offers on a date, ignoring bookings and limits. */
export function scheduledSlots(av: Availability, date: IsoDate): ClockTime[] {
  return cutWindows(windowsFor(av, date), av.rules.slotMinutes, av.rules.bufferMinutes);
}

/** Total weekly slots for a weekday row ("15 slots"). */
export function slotsInWindows(windows: TimeWindow[], av: Availability): number {
  return cutWindows(windows, av.rules.slotMinutes, av.rules.bufferMinutes).length;
}

function overlaps(aStart: number, bStart: number, slotMs: number, bufferMs: number): boolean {
  return Math.abs(aStart - bStart) < slotMs + bufferMs;
}

/**
 * Slots this expert can still take on a date, given their own bookings.
 * `bookings` are this expert's requests (any status; non-occupying ones are ignored).
 */
export function openSlotsForExpert(
  av: Availability,
  date: IsoDate,
  bookings: Booking[],
  now: Date,
): ClockTime[] {
  if (!av.acceptingConsultations) return [];
  const today = istDate(now);
  if (date < today || date > addDays(today, av.rules.horizonDays)) return [];
  const earliest = now.getTime() + av.rules.minNoticeHours * 3_600_000;
  return freeTimes(av, date, bookings).filter((time) => istInstant(date, time).getTime() >= earliest);
}

/** Scheduled times on a date that don't clash with the expert's bookings or daily limit (no notice or horizon rules). */
function freeTimes(av: Availability, date: IsoDate, bookings: Booking[]): ClockTime[] {
  const slotMs = av.rules.slotMinutes * 60_000;
  const bufferMs = av.rules.bufferMinutes * 60_000;
  const taken = bookings
    .map(occupiedStart)
    .filter((s): s is string => Boolean(s) && istDate(s!) === date)
    .map((s) => Date.parse(s));
  if (taken.length >= av.rules.maxPerDay) return [];
  return scheduledSlots(av, date).filter((time) => {
    const start = istInstant(date, time).getTime();
    return !taken.some((t) => overlaps(start, t, slotMs, bufferMs));
  });
}

/** Does a call at `slotStart` overlap one of the expert's other calls (slot plus buffer)? */
export function clashes(av: Availability, slotStart: string, bookings: Booking[]): boolean {
  const at = Date.parse(slotStart);
  const span = (av.rules.slotMinutes + av.rules.bufferMinutes) * 60_000;
  return bookings.some((b) => {
    const s = occupiedStart(b);
    return s !== null && Math.abs(Date.parse(s) - at) < span;
  });
}

/**
 * Can this expert take a call starting at `slotStart`? Used when FUYL assigns
 * or confirms: the slot must be in their schedule and not clash with their
 * other calls. Notice and booking-horizon rules don't apply here, since FUYL
 * is placing a call the visitor already asked for.
 */
export function expertCanTake(av: Availability, slotStart: string, bookings: Booking[]): boolean {
  if (clashes(av, slotStart, bookings)) return false;
  if (!av.acceptingConsultations) return false;
  const date = istDate(slotStart);
  const at = new Date(slotStart).getTime();
  return freeTimes(av, date, bookings).some((t) => istInstant(date, t).getTime() === at);
}

export interface PoolExpert {
  id: string;
  availability: Availability;
}

export interface PooledSlot {
  time: ClockTime;
  /** ISO instant the slot starts. */
  start: string;
  /** Experts free at this time, after held unassigned requests. */
  capacity: number;
}

/** The visitor-facing pool: open slots across all consultation experts. */
export function pooledSlots(
  experts: PoolExpert[],
  requests: ConsultationRequest[],
  date: IsoDate,
  now: Date,
): PooledSlot[] {
  const free = new Map<ClockTime, number>();
  for (const e of experts) {
    const own = requests.filter((r) => r.expertId === e.id);
    for (const t of openSlotsForExpert(e.availability, date, own, now)) {
      free.set(t, (free.get(t) ?? 0) + 1);
    }
  }
  const held = requests.filter(
    (r) => !r.expertId && occupies(r) && istDate(r.slotStart) === date,
  );
  const out: PooledSlot[] = [];
  for (const [time, n] of free) {
    const start = istInstant(date, time).toISOString();
    const capacity = n - held.filter((r) => r.slotStart === start).length;
    if (capacity > 0) out.push({ time, start, capacity });
  }
  return out.sort((a, b) => a.time.localeCompare(b.time));
}

export type SlotState = "open" | "held" | "confirmed";

/** The expert's own board for a day: every scheduled slot and its state. */
export function slotBoard(
  av: Availability,
  date: IsoDate,
  bookings: Pick<ConsultationRequest, "slotStart" | "status">[],
): { time: ClockTime; state: SlotState }[] {
  return scheduledSlots(av, date).map((time) => {
    const start = istInstant(date, time).toISOString();
    const b = bookings.find((x) => x.slotStart === start && occupies(x));
    if (!b) return { time, state: "open" as const };
    return { time, state: b.status === "requested" ? ("held" as const) : ("confirmed" as const) };
  });
}
