import "server-only";
import type { ConsultationRequest } from "@/lib/domain/types";
import { getAssessmentSummary, type SummaryState } from "./assessment-share";
import { connectDB } from "./db";
import { RequestModel } from "./models";
import { plain } from "./serialize";
import { requireExpert } from "./session";

/**
 * A booking's wellness report, for the expert assigned to it only. Returns
 * null when the booking isn't theirs (or was cancelled), so the page 404s.
 */
export async function myBookingReport(id: string): Promise<{ request: ConsultationRequest; expertId: string; expertName: string; report: SummaryState } | null> {
  const e = await requireExpert();
  if (typeof id !== "string" || !/^[A-Za-z0-9_-]{4,64}$/.test(id)) return null;
  await connectDB();
  const doc = await RequestModel.findOne({ _id: id, expertId: e.id, status: { $ne: "cancelled" } }).lean();
  if (!doc) return null;
  const request = plain<ConsultationRequest>(doc);
  const report: SummaryState = request.assessment ? await getAssessmentSummary(id) : { state: "not_shared" };
  return { request, expertId: e.id, expertName: e.fullName, report };
}
