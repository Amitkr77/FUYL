import "server-only";
import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

/**
 * Storage for the standard assessment (Data, Consent and Delivery v1, "What we
 * store"): six collections, with contact details in `contacts` only, so one
 * deletion request clears a person everywhere. Before the contact form, only
 * anonymous `std_events` are written; answers stay in the browser.
 */

const ContactSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    /** E.164, e.g. +919812345678. */
    phone: { type: String, required: true, index: true },
    email: { type: String, required: true, lowercase: true, trim: true, index: true },
    firstSeen: { type: Date, default: () => new Date() },
    lastSeen: { type: Date, default: () => new Date() },
    /** Current marketing consent (tick 2); the history is in std_consents. */
    marketing: { type: Boolean, default: false },
    deletion: { requestedAt: Date, dueAt: Date, doneAt: Date, via: String },
  },
  { timestamps: true, collection: "std_contacts" },
);

const ConsentSchema = new Schema(
  {
    contactId: { type: Schema.Types.ObjectId, required: true, index: true },
    type: { type: String, enum: ["report", "marketing"], required: true },
    given: { type: Boolean, required: true },
    noticeVersion: { type: String, required: true },
    /** Where it was given or withdrawn: the contact form, an unsubscribe link, a STOP reply, the admin. */
    source: { type: String, default: "contact_form" },
    at: { type: Date, default: () => new Date() },
  },
  { collection: "std_consents" },
);

const AssessmentSchema = new Schema(
  {
    contactId: { type: Schema.Types.ObjectId, required: true, index: true },
    answers: { type: Schema.Types.Mixed, required: true },
    allAreas: { type: [String], default: [] },
    priorities: { type: [String], default: [] },
    concerns: { type: [String], default: [] },
    currentSupplements: { type: [String], default: [] },
    somethingElse: String,
    /** Profile fields kept for the dashboard's filters and audience panel. */
    ageBand: String,
    gender: String,
    diet: String,
    scores: { type: Schema.Types.Mixed, required: true },
    wellness: Number,
    band: String,
    pillars: { type: Schema.Types.Mixed },
    bmi: { value: Number, band: String },
    safety: { count: Number, conditions: [String], pregnant: Boolean },
    rulesVersion: Number,
    utm: { source: String, medium: String, campaign: String, content: String, term: String },
    company: { type: String, index: true },
    discountCode: String,
    /** Set when the 12-month retention rule removed the answers and report (anonymous counts stay). */
    anonymisedAt: Date,
    /** Anonymous funnel session that led here (joins events to the completion). */
    sid: String,
  },
  { timestamps: true, collection: "std_assessments", minimize: false },
);
AssessmentSchema.index({ createdAt: -1 });

const ReportSchema = new Schema(
  {
    assessmentId: { type: Schema.Types.ObjectId, required: true, index: true },
    contactId: { type: Schema.Types.ObjectId, required: true, index: true },
    /** sha256 of each link token issued for this report (a resend after the limit issues a fresh one). */
    tokenHashes: { type: [String], index: true },
    status: { type: String, enum: ["writing", "ready"], default: "writing" },
    facts: { type: Schema.Types.Mixed },
    inputPackage: { type: Schema.Types.Mixed },
    llmOutput: { type: Schema.Types.Mixed },
    report: { type: Schema.Types.Mixed },
    promptVersion: Number,
    rulesVersion: Number,
    model: String,
    /** AI provider that wrote the report (groq | openrouter); absent for template-only reports made without a call. */
    provider: String,
    /** Tokens, cost (US$, OpenRouter only) and serving host of the writer call. */
    usage: { promptTokens: Number, completionTokens: Number, costUsd: Number, host: String },
    checker: {
      result: { type: String, enum: ["passed", "fallback_fields", "all_fallback"] },
      /** Set when the whole report came from templates. */
      kind: { type: String, enum: ["timeout", "unreadable", "no_llm", "error"] },
      failures: { type: [Schema.Types.Mixed], default: [] },
      ms: Number,
    },
    shopClickedAt: Date,
    /** First click on "Book a Free Consultation" (report, PDF or email). */
    consultClickedAt: Date,
    viewedAt: Date,
  },
  // minimize: false keeps empty objects (e.g. report.extras) so stored reports keep their full shape.
  { timestamps: true, collection: "std_reports", minimize: false },
);
ReportSchema.index({ createdAt: -1 });

const DeliverySchema = new Schema(
  {
    reportId: { type: Schema.Types.ObjectId, required: true, index: true },
    contactId: { type: Schema.Types.ObjectId, required: true, index: true },
    channel: { type: String, enum: ["email", "whatsapp"], required: true },
    status: { type: String, enum: ["sent", "delivered", "read", "failed", "logged", "bounced"], required: true },
    /** Email only: when Gmail reported the address as undeliverable (see std/bounces.ts). */
    bouncedAt: Date,
    providerId: String,
    error: String,
    /** A resend after the 2-in-30-days limit. */
    resend: { type: Boolean, default: false },
  },
  { timestamps: true, collection: "std_deliveries" },
);
DeliverySchema.index({ createdAt: -1 });
/** WhatsApp status webhooks find the delivery by Meta's message id. */
DeliverySchema.index({ providerId: 1 }, { sparse: true });

/**
 * A report shared with a free consultation in the expert portal. Created when
 * "Book a Free Consultation" is clicked (or the booking's verified phone
 * matches a report) as a pending hand-off; the portal attaches its booking
 * once the person agrees. Removed automatically at expiresAt (TTL), when the
 * person's data is deleted, and withdrawn as soon as deletion is requested.
 */
const ConsultShareSchema = new Schema(
  {
    /** sha256 of the hand-off reference the portal holds (never the report's own link). */
    refHash: { type: String, required: true, unique: true },
    reportId: { type: Schema.Types.ObjectId, required: true, index: true },
    contactId: { type: Schema.Types.ObjectId, required: true, index: true },
    /** How it started: a button (report, email, pdf, whatsapp) or "phone" (matched at booking). */
    via: String,
    bookingId: { type: String, index: true },
    slotStart: Date,
    sharedAt: Date,
    /** Each time an expert opened the full report. */
    views: { type: [{ _id: false, at: Date, by: String }], default: undefined },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, collection: "std_consult_shares" },
);
ConsultShareSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

/** Funnel steps; anonymous (a random browser id, never contact details). */
const EventSchema = new Schema(
  {
    sid: { type: String, required: true },
    step: { type: String, required: true },
    screen: String,
    company: String,
    source: String,
    campaign: String,
    /** Age band and gender once answered (anonymous; for the admin filters). */
    age: String,
    gender: String,
    rulesVersion: Number,
    at: { type: Date, default: () => new Date() },
  },
  { collection: "std_events" },
);
EventSchema.index({ at: -1 });
EventSchema.index({ step: 1, at: -1 });
EventSchema.index({ sid: 1, step: 1, screen: 1 });

const CompanySchema = new Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    /** sha256 of the HR page's private link token. */
    hrTokenHash: { type: String, index: true },
    hrEnabled: { type: Boolean, default: true },
    contactEmail: String,
  },
  { timestamps: true, collection: "std_companies" },
);

export type ContactDoc = InferSchemaType<typeof ContactSchema>;
export type ConsentDoc = InferSchemaType<typeof ConsentSchema>;
export type StdAssessmentDoc = InferSchemaType<typeof AssessmentSchema>;
export type StdReportDoc = InferSchemaType<typeof ReportSchema>;
export type DeliveryDoc = InferSchemaType<typeof DeliverySchema>;
export type EventDoc = InferSchemaType<typeof EventSchema>;
export type CompanyDoc = InferSchemaType<typeof CompanySchema>;
export type ConsultShareDoc = InferSchemaType<typeof ConsultShareSchema>;

const model = <T>(name: string, schema: Schema): Model<T> => (mongoose.models[name] ?? mongoose.model(name, schema)) as unknown as Model<T>;

export const Contact = model<ContactDoc>("StdContact", ContactSchema);
export const Consent = model<ConsentDoc>("StdConsent", ConsentSchema);
export const StdAssessment = model<StdAssessmentDoc>("StdAssessment", AssessmentSchema);
export const StdReport = model<StdReportDoc>("StdReport", ReportSchema);
export const Delivery = model<DeliveryDoc>("StdDelivery", DeliverySchema);
export const FunnelEvent = model<EventDoc>("StdEvent", EventSchema);
export const Company = model<CompanyDoc>("StdCompany", CompanySchema);
export const ConsultShare = model<ConsultShareDoc>("StdConsultShare", ConsultShareSchema);

/** Report limit (R20): 2 new reports per phone number or email in 30 days. */
export const REPORT_LIMIT = { count: 2, days: 30 } as const;
