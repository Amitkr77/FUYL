import { connectDB } from "@/lib/db";
import { FunnelEvent, StdAssessment, StdReport } from "@/models/std";
import { sha256 } from "@/lib/crypto";
import { consultLink, type Medium } from "@/std/links";

export const dynamic = "force-dynamic";

const MEDIUMS = new Set<Medium>(["report", "whatsapp", "email", "pdf"]);

/** "Book a Free Consultation" button: count the click (report + funnel), then send the visitor to the booking page with UTM tags. */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const m = new URL(req.url).searchParams.get("m") as Medium | null;
  const medium: Medium = m && MEDIUMS.has(m) ? m : "report";
  if (/^[A-Za-z0-9_-]{16,64}$/.test(token)) {
    try {
      await connectDB();
      const doc = await StdReport.findOneAndUpdate({ tokenHashes: sha256(token) }, { $min: { consultClickedAt: new Date() } }, { projection: { assessmentId: 1 } }).lean();
      if (doc) {
        const a = await StdAssessment.findById(doc.assessmentId, { utm: 1, sid: 1, company: 1 }).lean();
        await FunnelEvent.create({
          sid: a?.sid ?? `report-${String(doc._id)}`,
          step: "consult_click",
          screen: medium,
          ...(a?.company ? { company: a.company } : {}),
          ...(a?.utm?.source ? { source: a.utm.source } : {}),
          ...(a?.utm?.campaign ? { campaign: a.utm.campaign } : {}),
        });
      }
    } catch (e) {
      console.warn("[std-consult]", e instanceof Error ? e.message : e);
    }
  }
  return new Response(null, { status: 302, headers: { Location: consultLink(medium), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}
