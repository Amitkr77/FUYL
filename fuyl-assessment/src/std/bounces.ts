import "server-only";
import { ImapFlow } from "imapflow";
import { env } from "@/lib/env";
import { connectDB } from "@/lib/db";
import { AppSetting } from "@/models/admin";
import { Contact, Delivery } from "@/models/std";

/**
 * Email bounces for Gmail SMTP. Gmail has no bounce webhook: it mails a
 * "Delivery Status Notification" from mailer-daemon to the sending account.
 * This reads those notifications only (read-only: nothing is marked, moved or
 * deleted) and marks the matching report email as bounced.
 */

const KEY = "bounces";
const DAY = 86_400_000;

export type Bounce = { messageId?: string; recipient?: string; status?: string; reason: string; at: Date };

/** Pull the failed recipient, the status code and the original Message-ID out of a bounce notification. */
export function parseBounce(raw: string, at: Date): Bounce | null {
  const text = raw.replace(/\r\n/g, "\n");
  const recipient = text.match(/^Final-Recipient:\s*rfc822;\s*<?([^\s>]+@[^\s>]+)>?/im)?.[1]?.toLowerCase();
  const status = text.match(/^Status:\s*(\d\.\d{1,3}\.\d{1,3})/im)?.[1];
  // Only permanent (5.x.x) and delayed-then-failed (4.x.x reported as failure) notices count; "delayed" warnings are skipped.
  if (/^Action:\s*delayed/im.test(text) && !/^Action:\s*failed/im.test(text)) return null;
  if (!recipient && !status) return null;
  const diag = text.match(/^Diagnostic-Code:\s*[^;\n]*;\s*([\s\S]*?)(?:\n\S|\n\n)/im)?.[1]
    ?.replace(/\b\d{3}[- ]\d\.\d{1,3}\.\d{1,3}\s*/g, "")
    .replace(/\s+/g, " ")
    .replace(/\s*https?:\/\/\S+.*$/, "")
    .trim();
  // The original message's headers come after the delivery-status part.
  const original = text.slice(text.search(/^Final-Recipient:/im) >= 0 ? text.search(/^Final-Recipient:/im) : 0);
  const messageId = original.match(/^Message-ID:\s*(<[^>\s]+>)/im)?.[1];
  return { messageId, recipient, status, reason: (diag || (status ? `Status ${status}` : "Bounced")).slice(0, 300), at };
}

/** Read new bounce notifications and mark the matching deliveries. Safe to run repeatedly. */
export async function checkBounces(opts: { days?: number } = {}) {
  const { SMTP_HOST, SMTP_USER, SMTP_PASS } = env();
  if (!SMTP_HOST || !/gmail\.com$/i.test(SMTP_HOST) || !SMTP_USER || !SMTP_PASS) return { skipped: "Gmail SMTP not configured" as const };
  await connectDB();
  const state = (await AppSetting.findById(KEY).lean())?.value as { lastCheck?: string } | undefined;
  // Look back a day before the last check so a notice that arrived during a run isn't missed.
  const since = new Date(state?.lastCheck ? new Date(state.lastCheck).getTime() - DAY : Date.now() - (opts.days ?? 30) * DAY);
  const started = new Date();

  const client = new ImapFlow({ host: "imap.gmail.com", port: 993, secure: true, auth: { user: SMTP_USER, pass: SMTP_PASS }, logger: false });
  const bounces: Bounce[] = [];
  await client.connect();
  try {
    const lock = await client.getMailboxLock("INBOX", { readOnly: true });
    try {
      const uids = (await client.search({ from: "mailer-daemon", since }, { uid: true })) || [];
      for await (const msg of client.fetch(uids, { source: true, internalDate: true }, { uid: true })) {
        if (!msg.source) continue;
        const at = msg.internalDate instanceof Date ? msg.internalDate : new Date();
        const b = parseBounce(msg.source.toString("utf8"), at);
        if (b) bounces.push(b);
      }
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => {});
  }

  let marked = 0;
  let unmatched = 0;
  for (const b of bounces) {
    // Best match: the Message-ID we stored when sending. Otherwise the newest report email to that address sent before the bounce.
    let d = b.messageId ? await Delivery.findOne({ channel: "email", providerId: b.messageId }) : null;
    if (!d && b.recipient) {
      const contacts = await Contact.find({ email: b.recipient }, { _id: 1 }).lean();
      if (contacts.length)
        d = await Delivery.findOne({ channel: "email", contactId: { $in: contacts.map((c) => c._id) }, createdAt: { $lte: b.at, $gte: new Date(b.at.getTime() - 3 * DAY) } }).sort({
          createdAt: -1,
        });
    }
    if (!d) {
      unmatched++;
      continue;
    }
    if (d.status === "bounced") continue;
    d.status = "bounced";
    d.error = b.reason;
    d.set("bouncedAt", b.at);
    await d.save();
    marked++;
  }
  await AppSetting.updateOne({ _id: KEY }, { $set: { value: { lastCheck: started.toISOString(), found: bounces.length, marked, unmatched } } }, { upsert: true });
  return { found: bounces.length, marked, unmatched, since };
}
