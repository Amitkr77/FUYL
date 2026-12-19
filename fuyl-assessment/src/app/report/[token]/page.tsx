import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReportPending } from "@/components/std/ReportPending";
import { StdReport } from "@/components/std/StdReport";
import { Contact, FunnelEvent, StdAssessment, StdReport as StdReportModel } from "@/models/std";
import type { Facts } from "@/std/facts";
import { ensureReady, reportByToken } from "@/std/service";

export const metadata: Metadata = { title: "Your Wellness Report", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

/**
 * Report link (long random token). Shows the saved report, never rebuilt
 * (Data, Consent and Delivery v1). No ad pixels on this page.
 */
export default async function ReportPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const doc = await reportByToken(token);
  if (!doc) notFound();
  const contact = await Contact.findById(doc.contactId, { deletion: 1 }).lean();
  if (contact?.deletion?.doneAt) notFound();

  const report = await ensureReady(doc.toObject());
  if (!report) {
    const f = doc.facts as Facts;
    return (
      <main className="relative z-10 min-h-dvh" style={{ background: "#f5f3ee" }}>
        <ReportPending
          token={token}
          firstName={f.user.firstName}
          wellness={f.scores.wellness}
          band={f.scores.band}
          pillars={f.scores.pillars.map((p) => ({ id: p.id, name: p.name, score: p.score, band: p.band }))}
        />
      </main>
    );
  }

  if (!doc.viewedAt) {
    await StdReportModel.updateOne({ _id: doc._id, viewedAt: { $exists: false } }, { $set: { viewedAt: new Date() } }).catch(() => {});
    const a = await StdAssessment.findById(doc.assessmentId, { sid: 1, company: 1 }).lean();
    if (a?.sid) {
      await FunnelEvent.updateOne(
        { sid: a.sid, step: "report_view", screen: null },
        { $setOnInsert: { sid: a.sid, step: "report_view", at: new Date(), ...(a.company ? { company: a.company } : {}) } },
        { upsert: true },
      ).catch(() => {});
    }
  }

  return (
    <main className="relative z-10 min-h-dvh" style={{ background: "#f5f3ee" }}>
      <StdReport report={report} token={token} />
    </main>
  );
}
