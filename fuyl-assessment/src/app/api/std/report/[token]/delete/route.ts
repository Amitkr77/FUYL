import { fail, json } from "@/lib/api";
import { clientIp, rateLimitShared } from "@/lib/rateLimit";
import { Contact } from "@/models/std";
import { reportByToken } from "@/std/service";

export const dynamic = "force-dynamic";

const DAY = 86_400_000;

/**
 * "Delete my data" (Data, Consent and Delivery v1): records the request; the
 * team completes it within 30 days (admin → Contacts → deletion queue).
 */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  if (!(await rateLimitShared(`std-delete:${clientIp(req)}`, 10, 60 * 60_000)).ok) return fail("Too many requests. Please try again later.", 429);
  const { token } = await params;
  const doc = await reportByToken(token);
  if (!doc) return fail("This report link isn't valid.", 404);
  const contact = await Contact.findById(doc.contactId);
  if (!contact) return fail("This report link isn't valid.", 404);
  if (!contact.deletion?.requestedAt) {
    const now = new Date();
    contact.deletion = { requestedAt: now, dueAt: new Date(now.getTime() + 30 * DAY), via: "report_link" };
    await contact.save();
  }
  return json({ ok: true, dueAt: contact.deletion?.dueAt });
}
