import "server-only";
import { retryFailedCodes } from "./shopify-discounts";
import type { ConsultationRequest, Expert } from "@/lib/domain/types";
import { audit } from "./audit";
import { sendQueuedBroadcasts } from "./broadcasts";
import { addDays, istDate } from "@/lib/time";
import { alertAdmins, cancelRequest, sendFeedbackReminders, varsFor } from "./consultations";
import { connectDB } from "./db";
import { notify, retryFailed } from "./messaging";
import { ExpertModel, RequestModel } from "./models";
import { plain, plainAll } from "./serialize";

/** IST hour (0-23) of an instant. */
const istHour = (d: Date) => Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Asia/Kolkata" }).format(d));

/** Day-before reminders go out from 9 am IST, so nobody is messaged at night. */
const DAY_BEFORE_FROM_HOUR = 9;
/** How far back outcome prompts still go out, so a missed or once-a-day run catches up. */
const OUTCOME_LOOKBACK_HOURS = 30;

/** Which reminders are due for a confirmed call now (pure, for tests). */
export function remindersDue(r: Pick<ConsultationRequest, "slotStart" | "remindersSent" | "confirmedAt">, now: Date): ("24h" | "1h" | "outcome")[] {
  const start = Date.parse(r.slotStart);
  const sent = new Set(r.remindersSent ?? []);
  const until = start - now.getTime();
  const due: ("24h" | "1h" | "outcome")[] = [];
  // "Tomorrow" reminder: the call is tomorrow (IST) and it's daytime. Skipped if the call was confirmed in the last
  // three hours, since the confirmation itself just went out.
  const justConfirmed = r.confirmedAt && now.getTime() - Date.parse(r.confirmedAt) < 3 * 3_600_000;
  if (!sent.has("24h") && until > 60 * 60_000 && istDate(r.slotStart) === addDays(istDate(now), 1) && istHour(now) >= DAY_BEFORE_FROM_HOUR && !justConfirmed) due.push("24h");
  if (!sent.has("1h") && until > 0 && until <= 60 * 60_000) due.push("1h");
  if (!sent.has("outcome") && -until >= 30 * 60_000 && -until <= OUTCOME_LOOKBACK_HOURS * 3_600_000) due.push("outcome");
  return due;
}

/**
 * Background work, run by calling /api/cron (every 5 minutes ideally; see README):
 *  - release slots whose hold time passed unconfirmed, and alert admins
 *  - cancel requests whose time passed without being confirmed, and tell the visitor
 *  - day-before and 1-hour reminders for confirmed consultations
 *  - ask experts to log the outcome after the call
 *  - retry failed messages
 * Each step marks what it did, so overlapping runs don't repeat messages.
 */
export async function runCron(now = new Date()) {
  await connectDB();
  const out = { holdsReleased: 0, expiredCancelled: 0, reminders: 0, outcomePrompts: 0, retried: 0, codesRetried: 0, shopifyOrdersAdded: 0, movedToOfferFlow: 0, bulkSent: 0, feedbackReminders: 0 };

  // 0. Open applications that haven't accepted terms use the offer flow.
  const { moveOpenApplications } = await import("./offer-flow");
  out.movedToOfferFlow = await moveOpenApplications();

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

  // 2. Requests whose time came and went without a confirmed expert (or an answered new time): close them
  //    and apologise, instead of leaving the visitor waiting.
  const stale = plainAll<ConsultationRequest>(
    await RequestModel.find({
      $or: [
        { status: { $in: ["requested", "reassigned"] }, slotStart: { $lt: now } },
        { status: "rescheduled", proposedSlotStart: { $lt: now } },
      ],
    })
      .limit(50)
      .lean(),
  );
  for (const r of stale) {
    const res = await cancelRequest(r.id, "system", "We couldn't confirm an expert in time. We're sorry about that.");
    if (res.ok) out.expiredCancelled++;
  }

  // 3. Reminders and 4. outcome prompts for confirmed consultations around now.
  const confirmed = plainAll<ConsultationRequest>(
    await RequestModel.find({
      status: "confirmed",
      slotStart: { $gte: new Date(now.getTime() - OUTCOME_LOOKBACK_HOURS * 3_600_000), $lte: new Date(now.getTime() + 48 * 3_600_000) },
    }).lean(),
  );
  const experts = new Map<string, Expert>();
  for (const e of await ExpertModel.find({ _id: { $in: [...new Set(confirmed.map((r) => r.expertId).filter(Boolean))] } }).lean()) {
    const x = plain<Expert>(e);
    experts.set(x.id, x);
  }
  for (const r of confirmed) {
    const e = r.expertId ? experts.get(r.expertId) : undefined;
    for (const key of remindersDue(r, now)) {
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

  // 4b. One rating reminder a day after the thank-you, for customers who haven't rated.
  out.feedbackReminders = await sendFeedbackReminders(now);

  // 5. Retries.
  out.retried = await retryFailed();
  // Bulk WhatsApp sends nobody kept the page open for.
  out.bulkSent = await sendQueuedBroadcasts();
  // Shopify discount codes that failed to sync.
  out.codesRetried = await retryFailedCodes();

  // Safety net for the order webhook: replay the last 3 days of Shopify orders (known ones are skipped).
  const { shopifyConnected } = await import("./shopify-client");
  if (shopifyConnected()) {
    const { syncShopifyOrders } = await import("./shopify-orders");
    const r = await syncShopifyOrders({ days: 3 }).catch((err) => {
      console.error("[cron] Shopify order sync failed", err);
      return null;
    });
    out.shopifyOrdersAdded = r?.added ?? 0;
  }
  return out;
}
