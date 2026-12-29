import { clientIp, rateLimitShared } from "@/lib/rateLimit";
import { env } from "@/lib/env";
import { FunnelEvent, StdAssessment } from "@/models/std";
import { trackedConsultUrl, trackedShopUrl } from "@/std/links";
import { renderReportPdf } from "@/std/pdf/render";
import { ensureReady, reportByToken } from "@/std/service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;

/** Download the report as a PDF (same secret link as the report page). */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!(await rateLimitShared(`std-pdf:${clientIp(req)}`, 20, 10 * 60_000)).ok) return new Response("Too many downloads. Please wait a few minutes.", { status: 429 });
  const doc = await reportByToken(token);
  if (!doc) return new Response("Not found", { status: 404 });
  const report = await ensureReady(doc.toObject());
  if (!report) return new Response("Your report is still being prepared. Please try again in a few seconds.", { status: 409 });

  const { APP_URL } = env();
  const pdf = await renderReportPdf(report, { shopUrl: trackedShopUrl(APP_URL, token, "pdf"), consultUrl: trackedConsultUrl(APP_URL, token, "pdf") });
  StdAssessment.findById(doc.assessmentId, { sid: 1 })
    .lean()
    .then(async (a) => {
      if (a?.sid) await FunnelEvent.updateOne({ sid: a.sid, step: "pdf_download", screen: null }, { $setOnInsert: { sid: a.sid, step: "pdf_download", at: new Date() } }, { upsert: true });
    })
    .catch(() => {});

  const file = `FUYL-Wellness-Report${report.firstName ? `-${report.firstName.replace(/[^\p{L}\p{N}]+/gu, "-")}` : ""}.pdf`;
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${encodeURIComponent(file).replace(/%2D/g, "-")}"; filename*=UTF-8''${encodeURIComponent(file)}`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
