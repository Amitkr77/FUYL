/**
 * Admin reports (spec "Reports": performance by profession, expert
 * scorecard, auto-flagged areas of improvement with suggested actions, and
 * recommendations for FUYL). Pure: the caller loads the numbers.
 */
import type { Profession } from "./domain/types";

export interface ScoreRow {
  id: string;
  name: string;
  profession: Profession;
  status: string;
  consultationsOptIn: boolean;
  assigned: number;
  confirmed: number;
  completed: number;
  noShow: number;
  recommended: number;
  converted: number;
  orders: number;
  revenue: number;
  commission: number;
  /** Average hours from request to confirmation, for requests routed to this expert. */
  avgConfirmHours: number | null;
  openSlotsNext7: number;
  agreementCurrent: boolean;
  contentApproved: number;
}

export interface Flag {
  level: "warn" | "info";
  text: string;
  action: string;
}

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
export const showRate = (r: Pick<ScoreRow, "completed" | "noShow">) => pct(r.completed, r.completed + r.noShow);
export const conversion = (r: Pick<ScoreRow, "converted" | "completed">) => pct(r.converted, r.completed);
export const revenuePerLead = (r: Pick<ScoreRow, "revenue" | "assigned">) => (r.assigned ? Math.round(r.revenue / r.assigned) : 0);

export function flagsFor(r: ScoreRow): Flag[] {
  const f: Flag[] = [];
  if (!r.agreementCurrent) f.push({ level: "warn", text: "Hasn't accepted the latest agreement", action: "Payouts are on hold until they accept. Send a reminder from Agreements." });
  if (r.consultationsOptIn && r.status === "active" && r.openSlotsNext7 === 0)
    f.push({ level: "warn", text: "No open consultation slots in the next 7 days", action: "Ask them to add hours, or turn off Free Consultations for now." });
  if (r.completed + r.noShow >= 5 && showRate(r) < 70)
    f.push({ level: "warn", text: `Show rate ${showRate(r)}%`, action: "Check reminders reach their visitors; ask them to message visitors before each call." });
  if (r.completed >= 5 && conversion(r) < 15)
    f.push({ level: "warn", text: `Converts ${conversion(r)}% of completed calls`, action: "Coach them on the Recommend flow and share the approved WhatsApp templates." });
  if (r.completed >= 4 && pct(r.recommended, r.completed) < 50)
    f.push({ level: "info", text: `Recommends after only ${pct(r.recommended, r.completed)}% of calls`, action: "Remind them to tap Recommend after each completed call." });
  if (r.status === "active" && r.orders === 0) f.push({ level: "info", text: "No orders in 30 days", action: "Check in, share the content kit and their QR code." });
  return f;
}

export interface ProfessionRow {
  profession: Profession;
  experts: number;
  activeExperts: number;
  assigned: number;
  completed: number;
  converted: number;
  orders: number;
  revenue: number;
  commission: number;
}

/** Roll the scorecard up by profession. "Active" = at least one attributed order in 30 days (spec metric). */
export function byProfession(rows: ScoreRow[]): ProfessionRow[] {
  const map = new Map<Profession, ProfessionRow>();
  for (const r of rows) {
    const p = map.get(r.profession) ?? { profession: r.profession, experts: 0, activeExperts: 0, assigned: 0, completed: 0, converted: 0, orders: 0, revenue: 0, commission: 0 };
    p.experts++;
    if (r.orders > 0) p.activeExperts++;
    p.assigned += r.assigned;
    p.completed += r.completed;
    p.converted += r.converted;
    p.orders += r.orders;
    p.revenue += r.revenue;
    p.commission += r.commission;
    map.set(r.profession, p);
  }
  return [...map.values()].sort((a, b) => b.revenue - a.revenue);
}

export interface DemandInput {
  /** Requests in the period: slot hour (IST, 0–23) and visitor language. */
  requests: { hour: number; language: string }[];
  /** Open slots in the next 14 days across consultation experts, by IST hour. */
  supplyHours: number[];
  /** Languages spoken by experts taking consultations. */
  expertLanguages: string[];
  /** Completed calls that got a recommendation: hours between the call and the recommendation, and whether it converted. */
  followUps: { delayHours: number; converted: boolean }[];
}

export function recommendations(rows: ScoreRow[], d: DemandInput): string[] {
  const out: string[] = [];

  const ranked = rows.filter((r) => r.completed >= 5).sort((a, b) => conversion(b) - conversion(a));
  if (ranked.length >= 2) {
    const top = ranked.slice(0, 2);
    const low = ranked[ranked.length - 1];
    out.push(
      `Lead routing: ${top.map((r) => `${r.name} (${conversion(r)}%)`).join(" and ")} convert best. Route more matching leads to them` +
        (conversion(low) < conversion(top[top.length - 1]) ? `, and pair ${low.name} (${conversion(low)}%) with coaching before adding leads.` : "."),
    );
  }

  if (d.requests.length >= 5) {
    const demandEvening = pct(d.requests.filter((r) => r.hour >= 18).length, d.requests.length);
    const supplyEvening = pct(d.supplyHours.filter((h) => h >= 18).length, d.supplyHours.length);
    if (demandEvening - supplyEvening >= 10)
      out.push(`Evening gap: ${demandEvening}% of requests are for 6 pm or later, but only ${supplyEvening}% of open slots are. Ask experts for evening hours or recruit for evenings.`);
  }

  const spoken = new Set(d.expertLanguages.map((l) => l.toLowerCase()));
  const byLang = new Map<string, number>();
  for (const r of d.requests) byLang.set(r.language, (byLang.get(r.language) ?? 0) + 1);
  for (const [lang, n] of byLang) {
    if (n >= 3 && !spoken.has(lang.toLowerCase()))
      out.push(`Language gap: ${n} visitors asked for ${lang}, and no consultation expert speaks it. Recruit a ${lang}-speaking expert.`);
  }

  const fast = d.followUps.filter((f) => f.delayHours <= 2);
  const slow = d.followUps.filter((f) => f.delayHours > 2);
  if (fast.length >= 3 && slow.length >= 3) {
    const a = pct(fast.filter((f) => f.converted).length, fast.length);
    const b = pct(slow.filter((f) => f.converted).length, slow.length);
    if (a > b) out.push(`Follow-up timing: recommendations sent within 2 hours of the call convert at ${a}%, against ${b}% when sent later. Prompt experts to recommend straight after the call.`);
    else if (b > a) out.push(`Follow-up timing: later recommendations convert better (${b}% vs ${a}% within 2 hours). Test a next-day follow-up template.`);
  }
  if (!out.length) out.push("Not enough data yet for recommendations. They appear once there are a few weeks of consultations.");
  return out;
}
