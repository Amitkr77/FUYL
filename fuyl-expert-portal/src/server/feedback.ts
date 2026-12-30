import "server-only";
import { type RatingSummary, summarise } from "@/lib/feedback";
import { connectDB } from "./db";
import { ExpertModel, RequestModel } from "./models";

export interface FeedbackRow {
  id: string;
  rating: number;
  comment?: string;
  tags: string[];
  at: string;
  slotStart: string;
  expertId?: string;
  expertName: string;
  visitorName: string;
  visitorPhone: string;
}

interface RawRequest {
  _id: string;
  slotStart: Date;
  expertId?: string;
  removedExpertName?: string;
  visitor: { name: string; phone: string };
  feedback: { rating: number; comment?: string; tags?: string[]; at: Date };
}

export type RatingFilter = "all" | "low" | "high" | "1" | "2" | "3" | "4" | "5";

function ratingQuery(f: RatingFilter) {
  if (f === "low") return { $lte: 2 };
  if (f === "high") return { $gte: 4 };
  if (/^[1-5]$/.test(f)) return Number(f);
  return { $gte: 1 };
}

/** Every rating customers left, newest first (admin). */
export async function listFeedback(opts: { expertId?: string; rating?: RatingFilter; limit?: number } = {}): Promise<{ rows: FeedbackRow[]; summary: RatingSummary; experts: { id: string; name: string }[] }> {
  await connectDB();
  const q: Record<string, unknown> = { "feedback.rating": ratingQuery(opts.rating ?? "all") };
  if (opts.expertId) q.expertId = opts.expertId;
  const raw = await RequestModel.find(q, { slotStart: 1, expertId: 1, removedExpertName: 1, visitor: 1, feedback: 1 })
    .sort({ "feedback.at": -1 })
    .limit(opts.limit ?? 500)
    .lean<RawRequest[]>();
  // The summary covers everything matching the expert filter, whatever the rating filter.
  const allRatings = await RequestModel.find(opts.expertId ? { expertId: opts.expertId, "feedback.rating": { $gte: 1 } } : { "feedback.rating": { $gte: 1 } }, { "feedback.rating": 1 }).lean<{ feedback: { rating: number } }[]>();
  const rated = await RequestModel.distinct("expertId", { "feedback.rating": { $gte: 1 } });
  const people = await ExpertModel.find({ _id: { $in: [...new Set([...rated, ...raw.map((r) => r.expertId)].filter(Boolean))] } }, { fullName: 1, displayName: 1 }).lean<{ _id: string; fullName: string; displayName?: string }[]>();
  const name = new Map(people.map((p) => [p._id, p.displayName || p.fullName]));
  return {
    rows: raw.map((r) => ({
      id: r._id,
      rating: r.feedback.rating,
      comment: r.feedback.comment,
      tags: r.feedback.tags ?? [],
      at: r.feedback.at.toISOString(),
      slotStart: new Date(r.slotStart).toISOString(),
      expertId: r.expertId,
      expertName: (r.expertId && name.get(r.expertId)) || r.removedExpertName || "Expert removed",
      visitorName: r.visitor.name,
      visitorPhone: r.visitor.phone,
    })),
    summary: summarise(allRatings.map((r) => r.feedback.rating)),
    experts: people.map((p) => ({ id: p._id, name: p.displayName || p.fullName })).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

export interface ExpertFeedback {
  summary: RatingSummary;
  /** Newest first, without the customer's name or number. Empty unless asked for. */
  recent: { rating: number; comment?: string; tags: string[]; at: string }[];
}

/** One expert's rating, and optionally their latest comments (admin profile and the expert's own portal). */
export async function expertFeedback(expertId: string, opts: { comments?: boolean; limit?: number } = {}): Promise<ExpertFeedback> {
  await connectDB();
  const raw = await RequestModel.find({ expertId, "feedback.rating": { $gte: 1 } }, { feedback: 1 })
    .sort({ "feedback.at": -1 })
    .lean<{ feedback: RawRequest["feedback"] }[]>();
  return {
    summary: summarise(raw.map((r) => r.feedback.rating)),
    recent: opts.comments
      ? raw.slice(0, opts.limit ?? 20).map((r) => ({ rating: r.feedback.rating, comment: r.feedback.comment, tags: r.feedback.tags ?? [], at: r.feedback.at.toISOString() }))
      : [],
  };
}
