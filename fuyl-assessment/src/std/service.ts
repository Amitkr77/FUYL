import "server-only";
import { after } from "next/server";
import { Types } from "mongoose";
import { connectDB } from "@/lib/db";
import { randomToken, sha256 } from "@/lib/crypto";
import { env } from "@/lib/env";
import { Consent, Contact, StdAssessment, StdReport, REPORT_LIMIT, type StdReportDoc } from "@/models/std";
import { buildFacts, concernsFor, type Facts } from "./facts";
import { isComplete, isUnder18, priorities, prune, pickedAreas, type Answers } from "./flow";
import { inputPackage } from "./prompt";
import { assemble, verifyReport, type Report } from "./report";
import { DISCOUNT, LINES, RULES_VERSION } from "./rules";
import { CONTACT_NOTICE_VERSION } from "./rules/copy";
import { normalisePhone, type SubmitBody } from "./contact";
import { writeReport } from "./writer";
import { deliverReport } from "./deliver";
import { shopLink } from "./links";

export type SubmitOutcome =
  | { kind: "created"; token: string; wellness: number }
  | { kind: "limited"; token: string; nextDate: string; message: string }
  | { kind: "invalid"; error: string };

const DAY = 86_400_000;

/**
 * The contact step (R20): validate the finished answers, store the contact and
 * both consents, then either build a new report (score now, words in the
 * background) or, over the limit, hand back the latest report and resend it.
 */
export async function submitAssessment(body: SubmitBody): Promise<SubmitOutcome> {
  const answers = prune(body.answers);
  if (isUnder18(answers)) return { kind: "invalid", error: "This assessment is for adults 18 and over." };
  if (!isComplete(answers)) return { kind: "invalid", error: "Some answers are missing. Please go back and finish the questions." };
  const phone = normalisePhone(body.contact.phone);
  if (!phone) return { kind: "invalid", error: "Please enter a valid WhatsApp number (10 digits, or with your country code)." };
  const email = body.contact.email;

  await connectDB();
  const now = new Date();
  let contact = await Contact.findOne({ phone, email });
  if (contact) {
    contact.name = body.contact.name;
    contact.lastSeen = now;
    if (body.consent.marketing) contact.marketing = true;
    await contact.save();
  } else {
    contact = await Contact.create({ name: body.contact.name, phone, email, marketing: body.consent.marketing });
  }
  await Consent.insertMany([
    { contactId: contact._id, type: "report", given: true, noticeVersion: CONTACT_NOTICE_VERSION, at: now },
    // Tick 2 is only recorded when given here; unticking never withdraws an earlier yes (that is the unsubscribe link's job).
    ...(body.consent.marketing ? [{ contactId: contact._id, type: "marketing", given: true, noticeVersion: CONTACT_NOTICE_VERSION, at: now }] : []),
  ]);

  // R20: count assessments for this phone number or email in the last 30 days.
  const related = await Contact.find({ $or: [{ phone }, { email }] }, { _id: 1 }).lean();
  const ids = related.map((c) => c._id);
  const since = new Date(now.getTime() - REPORT_LIMIT.days * DAY);
  const recent = await StdAssessment.find({ contactId: { $in: ids }, createdAt: { $gte: since } }, { _id: 1, createdAt: 1 }).sort({ createdAt: -1 }).lean();
  if (recent.length >= REPORT_LIMIT.count) {
    const latest = await StdReport.findOne({ assessmentId: { $in: recent.map((r) => r._id) } }).sort({ createdAt: -1 });
    if (latest) {
      const token = randomToken(32);
      latest.tokenHashes = [...(latest.tokenHashes ?? []), sha256(token)];
      await latest.save();
      const oldest = recent[REPORT_LIMIT.count - 1].createdAt as Date;
      const next = new Date(oldest.getTime() + REPORT_LIMIT.days * DAY);
      after(() => resend(latest._id, token).catch((e) => console.error("[std-report] resend failed", e)));
      return { kind: "limited", token, nextDate: next.toISOString(), message: limitMessage(next) };
    }
  }

  const facts = buildFacts(answers, { name: body.contact.name });
  const assessment = await StdAssessment.create({
    contactId: contact._id,
    answers,
    allAreas: pickedAreas(answers),
    priorities: priorities(answers),
    concerns: priorities(answers).flatMap((a) => concernsFor(answers, a)),
    currentSupplements: (answers.SU1?.ids ?? []).filter((x) => x !== "none"),
    ...(facts.extras.somethingElse ? { somethingElse: facts.extras.somethingElse } : {}),
    ageBand: answers.P1,
    gender: answers.P2,
    diet: answers.P4,
    scores: facts.scores,
    wellness: facts.scores.wellness,
    band: facts.scores.band,
    pillars: Object.fromEntries(facts.scores.pillars.map((p) => [p.id, p.score])),
    ...(facts.bmi ? { bmi: { value: facts.bmi.value, band: facts.bmi.band } } : {}),
    safety: facts.safety,
    rulesVersion: RULES_VERSION,
    utm: body.utm,
    ...(body.company ? { company: body.company } : {}),
    discountCode: DISCOUNT.code,
    ...(body.sid ? { sid: body.sid } : {}),
  });
  const token = randomToken(32);
  const report = await StdReport.create({
    assessmentId: assessment._id,
    contactId: contact._id,
    tokenHashes: [sha256(token)],
    status: "writing",
    facts,
    inputPackage: inputPackage(facts),
    rulesVersion: RULES_VERSION,
  });
  after(async () => {
    try {
      await finishReport(report._id, { allowLlm: await underDailyCap() });
      await deliverReport(report._id, token, { resend: false });
    } catch (e) {
      console.error("[std-report] build or delivery failed", e);
    }
  });
  return { kind: "created", token, wellness: facts.scores.wellness };
}

export const limitMessage = (next: Date) =>
  LINES.limitReached.replace("{date}", next.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }));

async function underDailyCap(): Promise<boolean> {
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  const used = await StdReport.countDocuments({ createdAt: { $gte: start }, "checker.kind": { $ne: "no_llm" }, status: "ready" });
  return used < env().STD_DAILY_REPORT_CAP;
}

/** Steps 4–8: write, check, assemble and store. Safe to call twice (only a "writing" report is finished). */
export async function finishReport(reportId: Types.ObjectId, opts: { allowLlm: boolean }): Promise<void> {
  const doc = await StdReport.findOne({ _id: reportId, status: "writing" });
  if (!doc) return;
  const facts = doc.facts as Facts;
  const written = await writeReport(facts, opts);
  const assessment = await StdAssessment.findById(doc.assessmentId, { utm: 1 }).lean();
  const report = assemble(facts, written.output, written.model, shopLink({ medium: "report", campaign: assessment?.utm?.campaign }));
  const problems = verifyReport(facts, report);
  if (problems.length) console.error("[std-report] verify failed", problems);
  await StdReport.updateOne(
    { _id: reportId, status: "writing" },
    {
      $set: {
        status: "ready",
        llmOutput: written.llmOutput,
        report,
        promptVersion: report.version.prompt,
        model: written.model,
        ...(written.provider ? { provider: written.provider } : {}),
        ...(written.usage ? { usage: written.usage } : {}),
        checker: { result: written.result, ...(written.kind ? { kind: written.kind } : {}), failures: [...written.failures, ...problems], ms: written.ms },
      },
    },
  );
}

async function resend(reportId: Types.ObjectId, token: string) {
  await deliverReport(reportId, token, { resend: true });
}

/** Look up a report by its link token. */
export async function reportByToken(token: string) {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  await connectDB();
  return StdReport.findOne({ tokenHashes: sha256(token) });
}

/**
 * A report still "writing" a minute after it was created lost its background
 * job (e.g. the function was stopped): finish it now from templates, so a
 * report link never hangs.
 */
export async function ensureReady(doc: StdReportDoc & { _id: Types.ObjectId; createdAt?: Date }): Promise<Report | null> {
  if (doc.status === "ready") return doc.report as Report;
  if (doc.createdAt && Date.now() - new Date(doc.createdAt).getTime() > 60_000) {
    await finishReport(doc._id, { allowLlm: false });
    const fresh = await StdReport.findById(doc._id, { report: 1 }).lean();
    return (fresh?.report as Report) ?? null;
  }
  return null;
}

export type { Answers };
