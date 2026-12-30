import "server-only";
import { connectDB } from "@/lib/db";
import { Consent, ConsultShare, Contact, Delivery, StdAssessment, StdReport } from "@/models/std";

/**
 * Retention (Data, Consent and Delivery v1):
 * - Without marketing consent: answers and report kept 12 months, then deleted;
 *   anonymous counts stay for analytics.
 * - With marketing consent: kept while the person stays in touch; reviewed after
 *   3 years of no activity (counted here, never deleted automatically).
 *
 * An expired assessment keeps only the anonymous fields the dashboard counts
 * (areas, concerns, scores, bands, age band, gender, diet, company, source). Its
 * answers, free text, exact BMI, conditions and report are removed, and it is
 * unlinked from the person. A contact with nothing left is anonymised the same
 * way a deletion request is.
 */

const DAY = 86_400_000;
export const RETENTION_MONTHS = 12;
export const MARKETING_REVIEW_YEARS = 3;

export function retentionCutoff(now = new Date()): Date {
  const d = new Date(now);
  d.setMonth(d.getMonth() - RETENTION_MONTHS);
  return d;
}

export interface RetentionRun {
  assessments: number;
  reports: number;
  deliveries: number;
  contacts: number;
  /** Marketing contacts with no activity for 3 years: for the founders to review. */
  reviewDue: number;
  dryRun: boolean;
}

export async function runRetention(opts: { now?: Date; dryRun?: boolean } = {}): Promise<RetentionRun> {
  await connectDB();
  const now = opts.now ?? new Date();
  const cutoff = retentionCutoff(now);
  const dryRun = Boolean(opts.dryRun);

  // People without marketing consent (never given, or withdrawn).
  const noMarketing = await Contact.find({ marketing: { $ne: true }, "deletion.doneAt": { $exists: false } }, { _id: 1 }).lean();
  const ids = noMarketing.map((c) => c._id);

  const expired = ids.length
    ? await StdAssessment.find({ contactId: { $in: ids }, createdAt: { $lt: cutoff } }, { _id: 1, contactId: 1 }).lean()
    : [];
  const expiredIds = expired.map((a) => a._id);

  let reports = 0;
  let deliveries = 0;
  if (expiredIds.length) {
    const reportIds = (await StdReport.find({ assessmentId: { $in: expiredIds } }, { _id: 1 }).lean()).map((r) => r._id);
    reports = reportIds.length;
    deliveries = await Delivery.countDocuments({ reportId: { $in: reportIds } });
    if (!dryRun) {
      await Delivery.deleteMany({ reportId: { $in: reportIds } });
      await ConsultShare.deleteMany({ reportId: { $in: reportIds } });
      await StdReport.deleteMany({ _id: { $in: reportIds } });
      await StdAssessment.collection.updateMany(
        { _id: { $in: expiredIds } },
        {
          $set: { answers: {}, contactId: null, anonymisedAt: now },
          $unset: { somethingElse: "", "bmi.value": "", "safety.conditions": "", discountCode: "", sid: "" },
        },
      );
    }
  }

  // Contacts with no remaining (linked) assessment and no activity for 12 months.
  const stale = ids.length ? await Contact.find({ _id: { $in: ids }, lastSeen: { $lt: cutoff } }, { _id: 1 }).lean() : [];
  const stillLinked = new Set(
    (await StdAssessment.distinct("contactId", { contactId: { $in: stale.map((c) => c._id) } })).map(String),
  );
  // In a dry run the expired assessments are still linked; count them as gone.
  const expiringByContact = new Map<string, number>();
  for (const a of expired) expiringByContact.set(String(a.contactId), (expiringByContact.get(String(a.contactId)) ?? 0) + 1);
  const toAnonymise = [];
  for (const c of stale) {
    const linked = dryRun
      ? (await StdAssessment.countDocuments({ contactId: c._id })) > (expiringByContact.get(String(c._id)) ?? 0)
      : stillLinked.has(String(c._id));
    if (!linked) toAnonymise.push(c._id);
  }
  if (!dryRun) {
    for (const id of toAnonymise) {
      await Promise.all([
        Consent.deleteMany({ contactId: id }),
        Delivery.deleteMany({ contactId: id }),
        ConsultShare.deleteMany({ contactId: id }),
        StdReport.deleteMany({ contactId: id }),
      ]);
      await Contact.updateOne(
        { _id: id },
        {
          $set: {
            name: "Deleted",
            phone: `deleted-${String(id)}`,
            email: `deleted-${String(id)}@deleted.invalid`,
            marketing: false,
            "deletion.doneAt": now,
            "deletion.via": "retention",
          },
        },
      );
    }
  }

  const reviewDue = await Contact.countDocuments({
    marketing: true,
    "deletion.doneAt": { $exists: false },
    lastSeen: { $lt: new Date(now.getTime() - MARKETING_REVIEW_YEARS * 365 * DAY) },
  });

  return { assessments: expiredIds.length, reports, deliveries, contacts: toAnonymise.length, reviewDue, dryRun };
}
