import "server-only";
import { retryFailedCodes } from "./shopify-discounts";
import type { ConsultationRequest, Expert } from "@/lib/domain/types";
import { audit } from "./audit";
import { alertAdmins, varsFor } from "./consultations";
import { connectDB } from "./db";
import { notify, retryFailed } from "./messaging";
import { ExpertModel, RequestModel } from "./models";
import { plain, plainAll } from "./serialize";

/**
 * Background work, run every few minutes by calling /api/cron:
 *  - release slots whose hold time passed unconfirmed, and alert admins
 *  - reminders 24 h and 1 h before confirmed consultations
 *  - ask experts to log the outcome after the call
 *  - retry failed messages
 * Each step marks what it did, so overlapping runs don't repeat messages.
 */
export async function runCron(now = new Date()) {
  await connectDB();
  const out = { holdsReleased: 0, reminders: 0, outcomePrompts: 0, retried: 0, codesRetried: 0 };

  // 1. Hold expiry.
  const expired = plainAll<ConsultationRequest>(
    await RequestModel.find({ status: { $in: ["requested", "reassigned"] }, holdUntil: { $lt: now }, holdReleasedAt: { $exists: false } }).lean(),
  );
  for (const r of expired) {
    const res = await RequestModel.updateOne({ _id: r.id, holdReleasedAt: { $exists: false } }, { $set: { holdReleasedAt: now } });
    if (!res.modifiedCount) continue;
    out.holdsReleased++;
    await alertAdmins("hold_expired", varsFor(r), r.id);
    await audit({ actor: "system", action: "consultation.hold_released", object: r.id });
  }

  // 2. Reminders and 3. outcome prompts for confirmed consultations around now.
  const confirmed = plainAll<ConsultationRequest>(
    await RequestModel.find({
      status: "confirmed",
      slotStart: { $gte: new Date(now.getTime() - 3 * 3_600_000), $lte: new Date(now.getTime() + 24 * 3_600_000) },
    }).lean(),
  );
  const experts = new Map<string, Expert>();
  for (const e of await ExpertModel.find({ _id: { $in: [...new Set(confirmed.map((r) => r.expertId).filter(Boolean))] } }).lean()) {
    const x = plain<Expert>(e);
    experts.set(x.id, x);
  }
  for (const r of confirmed) {
    const e = r.expertId ? experts.get(r.expertId) : undefined;
    const start = Date.parse(r.slotStart);
    const sent = new Set(r.remindersSent ?? []);
    const due: string[] = [];
    if (start > now.getTime() && start - now.getTime() <= 24 * 3_600_000 && start - now.getTime() > 60 * 60_000 && !sent.has("24h")) due.push("24h");
    if (start > now.getTime() && start - now.getTime() <= 60 * 60_000 && !sent.has("1h")) due.push("1h");
    if (now.getTime() - start >= 30 * 60_000 && !sent.has("outcome")) due.push("outcome");
    for (const key of due) {
      // Claim the reminder first so a parallel run can't send it twice.
      const claim = await RequestModel.updateOne({ _id: r.id, remindersSent: { $ne: key } }, { $addToSet: { remindersSent: key } });
      if (!claim.modifiedCount) continue;
      const v = varsFor(r, e);
      const ev = { ...v, name: e?.fullName.split(" ")[0] ?? "" };
      if (key === "outcome") {
        if (e) await notify("expert.log_outcome.whatsapp", e.phone, ev, { requestId: r.id, expertId: e.id });
        out.outcomePrompts++;
        continue;
      }
      await notify(`visitor.reminder_${key}.whatsapp`, r.visitor.phone, v, { requestId: r.id });
      if (key === "1h") await notify("visitor.reminder_1h.email", r.visitor.email, v, { requestId: r.id });
      if (e) await notify(`expert.reminder_${key}.whatsapp`, e.phone, ev, { requestId: r.id, expertId: e.id });
      out.reminders++;
    }
  }

  // 4. Retries.
  out.retried = await retryFailed();
  // Shopify discount codes that failed to sync.
  out.codesRetried = await retryFailedCodes();
  return out;
}
