import "server-only";
import type { ConsultationRequest, ConsultationStatus, Goal } from "@/lib/domain/types";
import { TAG_LABEL } from "@/lib/feedback";
import { CONSULT_LABEL, GOAL_LABEL } from "@/lib/format";
import { istDate } from "@/lib/time";
import { connectDB } from "./db";
import { ExpertModel, RequestModel } from "./models";
import { plainAll } from "./serialize";

export interface ReportFilters {
  from?: string; // YYYY-MM-DD (IST), call date
  to?: string;
  status?: ConsultationStatus | "all";
  expertId?: string;
  rated?: "all" | "rated" | "not_rated" | "low";
  repeat?: boolean;
  q?: string;
}

export interface ReportRow {
  id: string;
  bookedAt: string;
  slotStart: string;
  name: string;
  phone: string;
  email: string;
  gender: string;
  language: string;
  goals: string[];
  mode: "video" | "phone";
  expertId?: string;
  expertName: string;
  status: ConsultationStatus;
  statusLabel: string;
  rating?: number;
  tags: string[];
  comment?: string;
  ratedAt?: string;
  ordered: boolean;
  cancelReason?: string;
  wellness?: number;
  /** This booking's place among all of this customer's bookings (by phone), oldest first. */
  visit: number;
  /** All bookings this customer has made, whatever the filters. */
  visits: number;
}

export interface CustomerRow {
  phone: string;
  name: string;
  email: string;
  bookings: number;
  completed: number;
  firstAt: string;
  lastAt: string;
  experts: string[];
  goals: string[];
  averageRating: number | null;
  ordered: boolean;
}

const GENDER: Record<string, string> = { female: "Female", male: "Male", unspecified: "Not said" };

const istStart = (d: string) => new Date(`${d}T00:00:00+05:30`);

/** Every Free Consultation booking with its customer, expert and feedback, for Admin → Consultations report. */
export async function consultationReport(f: ReportFilters = {}, limit = 5000): Promise<{ rows: ReportRow[]; customers: CustomerRow[]; experts: { id: string; name: string }[]; total: number }> {
  await connectDB();
  const q: Record<string, unknown> = {};
  if (f.from || f.to) {
    const range: Record<string, Date> = {};
    if (f.from && /^\d{4}-\d{2}-\d{2}$/.test(f.from)) range.$gte = istStart(f.from);
    if (f.to && /^\d{4}-\d{2}-\d{2}$/.test(f.to)) range.$lt = new Date(istStart(f.to).getTime() + 86_400_000);
    if (Object.keys(range).length) q.slotStart = range;
  }
  if (f.status && f.status !== "all") q.status = f.status;
  if (f.expertId) q.expertId = f.expertId;
  if (f.rated === "rated") q["feedback.rating"] = { $gte: 1 };
  if (f.rated === "not_rated") q["feedback.rating"] = { $exists: false };
  if (f.rated === "low") q["feedback.rating"] = { $lte: 2 };
  const search = f.q?.trim();
  if (search) {
    const digits = search.replace(/\D/g, "");
    const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    q.$or = [{ "visitor.name": rx }, { "visitor.email": rx }, ...(digits.length >= 4 ? [{ "visitor.phone": new RegExp(digits.slice(-10)) }] : [])];
  }

  const found = plainAll<ConsultationRequest>(await RequestModel.find(q).sort({ slotStart: -1 }).limit(limit).lean());
  const total = await RequestModel.countDocuments(q);

  // Each customer's full history (by phone), so "booking 2 of 3" doesn't depend on the filters.
  const phones = [...new Set(found.map((r) => r.visitor.phone))];
  const history = await RequestModel.find({ "visitor.phone": { $in: phones } }, { "visitor.phone": 1, slotStart: 1, createdAt: 1 })
    .sort({ createdAt: 1 })
    .lean<{ _id: string; visitor: { phone: string } }[]>();
  const order = new Map<string, string[]>();
  for (const h of history) order.set(h.visitor.phone, [...(order.get(h.visitor.phone) ?? []), h._id]);

  const expertIds = [...new Set([...found.map((r) => r.expertId), ...(await RequestModel.distinct("expertId"))].filter(Boolean))] as string[];
  const people = await ExpertModel.find({ _id: { $in: expertIds } }, { fullName: 1, displayName: 1 }).lean<{ _id: string; fullName: string; displayName?: string }[]>();
  const name = new Map(people.map((p) => [p._id, p.displayName || p.fullName]));

  let rows: ReportRow[] = found.map((r) => {
    const ids = order.get(r.visitor.phone) ?? [r.id];
    return {
      id: r.id,
      bookedAt: r.createdAt,
      slotStart: r.slotStart,
      name: r.visitor.name,
      phone: r.visitor.phone,
      email: r.visitor.email,
      gender: GENDER[r.visitor.gender] ?? "",
      language: r.visitor.language,
      goals: r.visitor.goals.map((g: Goal) => GOAL_LABEL[g] ?? g),
      mode: r.mode,
      expertId: r.expertId,
      expertName: (r.expertId && name.get(r.expertId)) || (r.removedExpertName ? `${r.removedExpertName} (removed)` : "Not assigned"),
      status: r.status,
      statusLabel: CONSULT_LABEL[r.status] ?? r.status,
      rating: r.feedback?.rating,
      tags: (r.feedback?.tags ?? []).map((t) => TAG_LABEL[t] ?? t),
      comment: r.feedback?.comment,
      ratedAt: r.feedback?.at,
      ordered: Boolean(r.convertedOrderId),
      cancelReason: r.cancelReason,
      wellness: r.assessment?.wellness,
      visit: Math.max(1, ids.indexOf(r.id) + 1),
      visits: ids.length,
    };
  });
  if (f.repeat) rows = rows.filter((r) => r.visits > 1);

  return { rows, customers: groupByCustomer(rows), experts: people.map((p) => ({ id: p._id, name: p.displayName || p.fullName })).sort((a, b) => a.name.localeCompare(b.name)), total };
}

/** One line per customer (phone), from the rows shown. Newest customer activity first. */
export function groupByCustomer(rows: ReportRow[]): CustomerRow[] {
  const by = new Map<string, ReportRow[]>();
  for (const r of rows) by.set(r.phone, [...(by.get(r.phone) ?? []), r]);
  return [...by.values()]
    .map((list) => {
      const sorted = [...list].sort((a, b) => a.slotStart.localeCompare(b.slotStart));
      const latest = sorted[sorted.length - 1];
      const ratings = list.map((r) => r.rating).filter((x): x is number => typeof x === "number");
      return {
        phone: latest.phone,
        name: latest.name,
        email: latest.email,
        bookings: latest.visits,
        completed: list.filter((r) => r.status === "completed").length,
        firstAt: sorted[0].slotStart,
        lastAt: latest.slotStart,
        experts: [...new Set(sorted.map((r) => r.expertName))],
        goals: [...new Set(sorted.flatMap((r) => r.goals))],
        averageRating: ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : null,
        ordered: list.some((r) => r.ordered),
      };
    })
    .sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}

/** Parse the report's search params (page and Excel download share this). */
export function reportFilters(sp: URLSearchParams): ReportFilters {
  const status = sp.get("status") ?? "all";
  const rated = sp.get("rated") ?? "all";
  return {
    from: sp.get("from") || undefined,
    to: sp.get("to") || undefined,
    status: (status in CONSULT_LABEL ? status : "all") as ReportFilters["status"],
    expertId: sp.get("expert") || undefined,
    rated: (["all", "rated", "not_rated", "low"].includes(rated) ? rated : "all") as ReportFilters["rated"],
    repeat: sp.get("repeat") === "1",
    q: sp.get("q")?.slice(0, 80) || undefined,
  };
}

export const reportDay = (iso: string) => istDate(iso);
