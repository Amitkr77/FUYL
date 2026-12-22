import type { SupportCategory, SupportStatus } from "./domain/types";

export const SUPPORT_CATEGORIES: { value: SupportCategory; label: string }[] = [
  { value: "cant_join", label: "I couldn't join the call" },
  { value: "expert_no_show", label: "The expert didn't join" },
  { value: "change_time", label: "I need a different time" },
  { value: "no_confirmation", label: "I didn't get my confirmation" },
  { value: "products", label: "A question about products" },
  { value: "other", label: "Something else" },
];

export const SUPPORT_CATEGORY_LABEL = {
  ...Object.fromEntries(SUPPORT_CATEGORIES.map((c) => [c.value, c.label])),
  expert_query: "Query from an expert",
} as Record<SupportCategory, string>;

/** What an approved expert can raise a query about (their details are locked). */
export const EXPERT_QUERY_TOPICS = ["Profile details", "Payout details", "Commercials or terms", "Discount code", "Something else"] as const;

export const SUPPORT_STATUS_LABEL: Record<SupportStatus, string> = {
  open: "Open",
  in_progress: "In progress",
  resolved: "Resolved",
};

const URGENT: SupportCategory[] = ["cant_join", "expert_no_show"];

/**
 * Joining problems need help within minutes. They're urgent when no booking is
 * linked (we can't tell when the call is) or the call is from an hour ahead to
 * six hours ago.
 */
export function isUrgent(category: SupportCategory, slotStart: Date | string | undefined, now = new Date()): boolean {
  if (!URGENT.includes(category)) return false;
  if (!slotStart) return true;
  const t = new Date(slotStart).getTime();
  return t <= now.getTime() + 60 * 60_000 && t >= now.getTime() - 6 * 60 * 60_000;
}

const REF_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** "FUYL-7K3Q9M": short enough to read out on a call, no 0/O or 1/I. */
export function supportRef(random: Uint8Array): string {
  return "FUYL-" + Array.from(random.slice(0, 6), (b) => REF_CHARS[b % REF_CHARS.length]).join("");
}
