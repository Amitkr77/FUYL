import { redirect } from "next/navigation";
import { getReportLink } from "@/server/assessment-share";
import { myBookingReport } from "@/server/assessment-view";

/** "Open full report": a fresh link from the assessment app that works for a few minutes (it logs the opening). */
export async function GET(_req: Request, ctx: RouteContext<"/consultations/[id]/report/full">) {
  const { id } = await ctx.params;
  const found = await myBookingReport(id);
  if (!found || found.report.state !== "ok") return new Response("This report isn't shared with you.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  const url = await getReportLink(id, `expert ${found.expertId} (${found.expertName})`);
  if (!url) return new Response("The report couldn't be opened just now. Please go back and try again.", { status: 502, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  redirect(url);
}
