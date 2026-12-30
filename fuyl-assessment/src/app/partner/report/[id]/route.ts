import { CONSULT_URL, shopLink } from "@/std/links";
import { renderReportPdf } from "@/std/pdf/render";
import { shareForLink, verifyReportLink } from "@/std/share";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;

const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" };

/** The full report for the assigned expert: a signed link from the portal that lasts a few minutes. Shown inline. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const q = new URL(req.url).searchParams;
  if (!verifyReportLink(id, Number(q.get("e")), q.get("s") ?? "")) {
    return new Response("This link has expired. Open the report again from the expert portal.", { status: 403, headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });
  }
  const found = await shareForLink(id);
  if (!found) return new Response("This report is no longer shared.", { status: 410, headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });
  // Plain links in the expert's copy: their clicks shouldn't count as the person's.
  const pdf = await renderReportPdf(found.report, { shopUrl: shopLink({ medium: "pdf", campaign: "expert_copy" }), consultUrl: CONSULT_URL });
  const file = `FUYL-Wellness-Report${found.report.firstName ? `-${found.report.firstName.replace(/[^\p{L}\p{N}]+/gu, "-")}` : ""}.pdf`;
  return new Response(new Uint8Array(pdf), {
    headers: { ...headers, "Content-Type": "application/pdf", "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(file)}` },
  });
}
