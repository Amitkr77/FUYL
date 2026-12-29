import "server-only";
import type { Types } from "mongoose";
import { env } from "@/lib/env";
import { sendEmail } from "@/lib/email";
import { sendWhatsApp } from "@/lib/whatsapp/send";
import { Contact, Delivery, StdReport } from "@/models/std";
import type { Report } from "./report";
import { reportUrl, trackedConsultUrl, trackedShopUrl } from "./links";
import { renderReportPdf } from "./pdf/render";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Step 6 of the pipeline: email (link + PDF) and WhatsApp (template + PDF). Each send is recorded in std_deliveries. */
export async function deliverReport(reportId: Types.ObjectId, token: string, opts: { resend: boolean }) {
  const doc = await StdReport.findById(reportId, { report: 1, contactId: 1, status: 1 }).lean();
  if (!doc || doc.status !== "ready" || !doc.report) return;
  const contact = await Contact.findById(doc.contactId).lean();
  if (!contact || contact.deletion?.doneAt) return;
  const report = doc.report as Report;
  const { APP_URL } = env();
  const link = reportUrl(APP_URL, token);
  const pdf = await renderReportPdf(report, { shopUrl: trackedShopUrl(APP_URL, token, "pdf"), consultUrl: trackedConsultUrl(APP_URL, token, "pdf") }).catch((e) => {
    console.error("[std-report] PDF failed", e);
    return null;
  });
  const attachment = pdf ? { filename: "FUYL-Wellness-Report.pdf", content: pdf } : undefined;

  const mail = await sendEmail({
    to: contact.email,
    subject: "Your FUYL Wellness Report",
    html: emailHtml(report, contact.name, link, trackedShopUrl(APP_URL, token, "email"), trackedConsultUrl(APP_URL, token, "email"), `${link}/unsubscribe`),
    text: emailText(report, contact.name, link, trackedShopUrl(APP_URL, token, "email"), trackedConsultUrl(APP_URL, token, "email"), `${link}/unsubscribe`),
    ...(attachment ? { attachments: [{ ...attachment, contentType: "application/pdf" }] } : {}),
    unsubscribeUrl: `${link}/unsubscribe`,
  });
  const wa = await sendWhatsApp({ to: contact.phone, name: report.firstName || contact.name, score: report.s1.wellness, token, ...(attachment ? { pdf: attachment } : {}) });

  await Delivery.insertMany([
    {
      reportId,
      contactId: contact._id,
      channel: "email",
      status: mail.status,
      ...(mail.status === "sent" && mail.id ? { providerId: mail.id } : {}),
      ...(mail.status === "failed" ? { error: mail.error.slice(0, 300) } : {}),
      resend: opts.resend,
    },
    {
      reportId,
      contactId: contact._id,
      channel: "whatsapp",
      status: wa.status,
      ...(wa.status === "sent" && wa.id ? { providerId: wa.id } : {}),
      ...(wa.status === "failed" ? { error: wa.error.slice(0, 300) } : {}),
      resend: opts.resend,
    },
  ]);
}

function emailHtml(r: Report, name: string, link: string, shop: string, consult: string, unsubscribe: string): string {
  const first = esc(r.firstName || name);
  return `<!doctype html><html><body style="margin:0;background:#f5f3ee;font-family:Arial,Helvetica,sans-serif;color:#1f3a2e">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" style="max-width:560px;background:#ffffff;border-radius:16px" cellpadding="0" cellspacing="0">
<tr><td style="padding:28px 28px 8px"><div style="font-size:22px;letter-spacing:4px;color:#1f3a2e">FUYL</div></td></tr>
<tr><td style="padding:8px 28px">
<p style="font-size:16px;margin:0 0 12px">Hi ${first},</p>
<p style="font-size:16px;margin:0 0 16px">Your FUYL Wellness Report is ready.</p>
<p style="font-size:14px;margin:0;color:#5b6b62">Wellness Score</p>
<p style="font-size:40px;font-weight:bold;margin:0">${r.s1.wellness}<span style="font-size:16px;font-weight:normal;color:#5b6b62"> out of 100 · ${esc(r.s1.band)}</span></p>
<p style="font-size:16px;margin:16px 0 0;font-weight:bold">${esc(r.headline)}</p>
<p style="font-size:14px;margin:6px 0 20px;color:#5b6b62">${esc(r.subline)}</p>
<a href="${esc(link)}" style="display:inline-block;background:#1f3a2e;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:999px;font-size:15px">View your full report</a>
<p style="font-size:13px;margin:16px 0 0;color:#5b6b62">Your report is also attached as a PDF.</p>
</td></tr>
<tr><td style="padding:20px 28px 4px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#1f3a2e;border-radius:14px"><tr><td style="padding:20px">
<p style="font-size:17px;font-weight:bold;margin:0;color:#ffffff">Your next step</p>
<p style="font-size:14px;margin:6px 0 16px;color:#d6e0da">Start FUYL Complete+ with your report discount, or talk your report through with a FUYL expert for free.</p>
<a href="${esc(shop)}" style="display:block;background:#a8482a;color:#ffffff;text-decoration:none;padding:12px 16px;border-radius:12px;font-size:15px;font-weight:bold;text-align:center">Buy FUYL Complete+ · 10% off</a>
<a href="${esc(consult)}" style="display:block;background:#ffffff;color:#1f3a2e;text-decoration:none;padding:12px 16px;border-radius:12px;font-size:15px;font-weight:bold;text-align:center;margin-top:10px">Book a Free Consultation</a>
</td></tr></table>
</td></tr>
<tr><td style="padding:20px 28px 28px;font-size:11px;line-height:1.5;color:#7a857f">${esc(r.footer)}<br><br>
You are receiving this because you asked for your FUYL Wellness Report. <a href="${esc(unsubscribe)}" style="color:#7a857f">Unsubscribe from tips and offers</a> · <a href="${esc(link)}#delete" style="color:#7a857f">Delete my data</a></td></tr>
</table></td></tr></table></body></html>`;
}

function emailText(r: Report, name: string, link: string, shop: string, consult: string, unsubscribe: string): string {
  return [
    `Hi ${r.firstName || name},`,
    "",
    "Your FUYL Wellness Report is ready.",
    `Wellness Score: ${r.s1.wellness} out of 100 (${r.s1.band})`,
    "",
    r.headline,
    r.subline,
    "",
    `View your full report: ${link}`,
    "Your report is also attached as a PDF.",
    "",
    "Your next step:",
    `Buy FUYL Complete+ (10% off): ${shop}`,
    `Book a Free Consultation: ${consult}`,
    "",
    r.footer,
    "",
    `Unsubscribe from tips and offers: ${unsubscribe}`,
  ].join("\n");
}
