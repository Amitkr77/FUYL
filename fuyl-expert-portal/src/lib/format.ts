import type { ConsultationStatus, ContentStatus, Goal, OrderSource, Profession } from "./domain/types";

const TZ = "Asia/Kolkata";

const inrFmt = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
export const inr = (n: number) => `₹${inrFmt.format(n)}`;

const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-IN", { timeZone: TZ, ...opts });

/** "6:20 pm" */
export const time12 = (iso: string | Date) => fmt({ hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso)).toLowerCase();
/** "18 Dec" */
export const dayMonth = (iso: string | Date) => fmt({ day: "numeric", month: "short" }).format(new Date(iso));
/** "Mon 21" */
export const weekdayDay = (iso: string | Date) => fmt({ weekday: "short", day: "numeric" }).format(new Date(iso));
/** "Friday, 18 December" */
export const longDate = (iso: string | Date) => fmt({ weekday: "long", day: "numeric", month: "long" }).format(new Date(iso));
/** "Monday 21 December" */
export const weekdayLong = (iso: string | Date) => fmt({ weekday: "long", day: "numeric", month: "long" }).format(new Date(iso)).replace(",", "");
/** "December 2026" */
export const monthYear = (iso: string | Date) => fmt({ month: "long", year: "numeric" }).format(new Date(iso));
/** "5 January" */
export const dayMonthLong = (iso: string | Date) => fmt({ day: "numeric", month: "long" }).format(new Date(iso));

/** "HH:MM" (24h) → "5:30 pm" */
export function clock12(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const suffix = h >= 12 ? "pm" : "am";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function greeting(now: Date): string {
  const h = Number(fmt({ hour: "numeric", hour12: false }).format(now));
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");

export const GOAL_LABEL: Record<Goal, string> = {
  energy: "Energy",
  gut_health: "Gut health",
  weight: "Weight",
  fitness_recovery: "Fitness and recovery",
  immunity: "Immunity",
  skin_hair: "Skin and hair",
  stress_sleep: "Stress and sleep",
  general_wellness: "General wellness",
};

export const PROFESSION_LABEL: Record<Profession, string> = {
  nutritionist: "Nutritionist",
  dietitian: "Dietitian",
  doctor: "Doctor",
  gym_trainer: "Gym trainer",
  yoga_instructor: "Yoga instructor",
  life_coach: "Life coach",
};

export const SOURCE_LABEL: Record<OrderSource, string> = {
  code: "Your code",
  link: "Your link",
  fuyl_lead: "FUYL lead",
};

/** What the expert sees for each consultation status. */
export const CONSULT_LABEL: Record<ConsultationStatus, string> = {
  requested: "Awaiting FUYL",
  confirmed: "Confirmed",
  rescheduled: "Rescheduled",
  reassigned: "Reassigned",
  cancelled: "Cancelled",
  completed: "Completed",
  no_show: "No-show",
};

export const CONTENT_LABEL: Record<ContentStatus, string> = {
  submitted: "Submitted",
  in_review: "In review",
  changes_requested: "Changes requested",
  approved: "Approved",
  published: "Published",
  archived: "Archived",
};
