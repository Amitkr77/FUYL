import { Consent, Contact } from "@/models/std";
import { CONTACT_NOTICE_VERSION } from "@/std/rules/copy";
import { reportByToken } from "@/std/service";
import { clientIp, rateLimit } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

/**
 * Unsubscribe from tips and offers (withdraws tick 2). GET shows a one-button
 * page, so link scanners in mail apps can't unsubscribe anyone by opening the
 * link; POST does it (also the mail apps' one-click List-Unsubscribe).
 */
const page = (title: string, body: string, form = false) =>
  new Response(
    `<!doctype html><html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f5f3ee;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1f3a2e}
main{max-width:420px;margin:24px;padding:32px;background:#fff;border-radius:20px;text-align:center;box-shadow:0 10px 30px -15px rgba(0,0,0,.2)}
h1{font-size:20px;margin:0 0 10px}p{font-size:15px;line-height:1.5;color:#5b6b62;margin:0 0 20px}
button{background:#1f3a2e;color:#fff;border:0;border-radius:999px;padding:12px 24px;font-size:15px;cursor:pointer}.l{letter-spacing:4px;font-size:18px;margin-bottom:18px}</style></head>
<body><main><div class="l">FUYL</div><h1>${title}</h1><p>${body}</p>${form ? '<form method="post"><button type="submit">Unsubscribe</button></form>' : ""}</main></body></html>`,
    { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } },
  );

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const doc = await reportByToken((await params).token);
  if (!doc) return page("Link not valid", "This link isn't valid. If you need help, reply to the email we sent you.");
  return page("Stop tips and offers?", "You'll stop getting wellness tips and offers from FUYL. Your report stays available at its link.", true);
}

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  if (!rateLimit(`std-unsub:${clientIp(req)}`, 30, 60 * 60_000).ok) return page("Please try again later", "Too many requests from this connection.");
  const doc = await reportByToken((await params).token);
  if (!doc) return page("Link not valid", "This link isn't valid. If you need help, reply to the email we sent you.");
  const contact = await Contact.findById(doc.contactId);
  if (contact) {
    if (contact.marketing) {
      contact.marketing = false;
      await contact.save();
    }
    await Consent.create({ contactId: contact._id, type: "marketing", given: false, noticeVersion: CONTACT_NOTICE_VERSION, source: "unsubscribe_link" });
  }
  return page("You're unsubscribed", "You won't get tips or offers from FUYL any more. Your report stays available at its link.");
}
