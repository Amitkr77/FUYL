import { connectDB } from "@/lib/db";
import { FunnelEvent, StdAssessment, StdReport } from "@/models/std";
import { sha256 } from "@/lib/crypto";
import { clientIp, rateLimitShared } from "@/lib/rateLimit";
import { consultLink, type Medium } from "@/std/links";
import { createHandoff } from "@/std/share";

export const dynamic = "force-dynamic";

const MEDIUMS = new Set<Medium>(["report", "whatsapp", "email", "pdf"]);

/**
 * "Book a Free Consultation" button: count the click (report + funnel), then send the visitor to the booking page with
 * UTM tags and a hand-off reference, so the booking can carry the report if they agree (std/share.ts).
 */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const m = new URL(req.url).searchParams.get("m") as Medium | null;
  const medium: Medium = m && MEDIUMS.has(m) ? m : "report";
  let ref: string | null = null;
  if (/^[A-Za-z0-9_-]{16,64}$/.test(token)) {
    try {
      await connectDB();
      const doc = await StdReport.findOneAndUpdate({ tokenHashes: sha256(token) }, { $min: { consultClickedAt: new Date() } }, { projection: { assessmentId: 1, contactId: 1, status: 1 } }).lean();
      if (doc) {
        // Each click makes a hand-off (they lapse in 3 days); past the limit the button still works, without one.
        if (doc.status === "ready" && (await rateLimitShared(`std-consult:${clientIp(req)}`, 30, 10 * 60_000)).ok) ref = await createHandoff(doc._id, doc.contactId, medium);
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
  return new Response(null, { status: 302, headers: { Location: consultLink(medium, ref), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}
