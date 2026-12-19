/**
 * TDS on commission (spec "Compliance checklist"). Section 194H: once an
 * expert's commission in a financial year passes the threshold, TDS applies
 * to the whole year's commission, so the first payout over the line also
 * catches up on earlier ones. Rate and threshold live in Settings; confirm
 * them with the CA (the Income-tax Act, 2025 renumbers sections from 1 April 2026).
 */
import { istDate } from "./time";

/** Indian financial year of an instant, e.g. "2026-27" (1 April – 31 March, IST). */
export function financialYear(at: Date): string {
  const [y, m] = istDate(at).split("-").map(Number);
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

export function tdsFor(input: { gross: number; fyGrossBefore: number; fyTdsBefore: number; percent: number; threshold: number }): {
  gross: number;
  tds: number;
  net: number;
} {
  const { gross, fyGrossBefore, fyTdsBefore, percent, threshold } = input;
  const cumulative = fyGrossBefore + gross;
  if (gross <= 0 || cumulative <= threshold) return { gross, tds: 0, net: gross };
  const due = Math.round((cumulative * percent) / 100) - fyTdsBefore;
  const tds = Math.max(0, Math.min(due, gross));
  return { gross, tds, net: gross - tds };
}
