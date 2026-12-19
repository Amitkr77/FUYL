import { connectDB } from "@/lib/db";
import { FunnelEvent, StdAssessment, StdReport } from "@/models/std";
import { sha256 } from "@/lib/crypto";
import { shopLink, type Medium } from "@/std/links";

export const dynamic = "force-dynamic";

const MEDIUMS = new Set<Medium>(["report", "whatsapp", "email", "pdf"]);

/** Shop button: count the click (report + funnel), then send the visitor to the discount link with UTM tags. */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const m = new URL(req.url).searchParams.get("m") as Medium | null;
  const medium: Medium = m && MEDIUMS.has(m) ? m : "report";
  let campaign: string | undefined;
  if (/^[A-Za-z0-9_-]{16,64}$/.test(token)) {
    try {
      await connectDB();
      const doc = await StdReport.findOneAndUpdate({ tokenHashes: sha256(token) }, { $min: { shopClickedAt: new Date() } }, { projection: { assessmentId: 1 } }).lean();
      if (doc) {
        const a = await StdAssessment.findById(doc.assessmentId, { utm: 1, sid: 1, company: 1 }).lean();
        campaign = a?.utm?.campaign ?? undefined;
        await FunnelEvent.create({
          sid: a?.sid ?? `report-${String(doc._id)}`,
          step: "shop_click",
          screen: medium,
          ...(a?.company ? { company: a.company } : {}),
          ...(a?.utm?.source ? { source: a.utm.source } : {}),
          ...(campaign ? { campaign } : {}),
        });
      }
    } catch (e) {
      console.warn("[std-shop]", e instanceof Error ? e.message : e);
    }
  }
  return new Response(null, { status: 302, headers: { Location: shopLink({ medium, campaign }), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}
