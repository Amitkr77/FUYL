import "server-only";
import mongoose, { Schema, type Model, type SchemaDefinition, type SchemaOptions } from "mongoose";

/**
 * MongoDB collections (spec "Core data model"). Ids are strings ("exp_…")
 * so domain objects map 1:1. Dates are stored as Date and serialised to ISO
 * strings by ./serialize.ts.
 */

function model<T>(name: string, schema: Schema, collection: string): Model<T> {
  // Cast through unknown: asserting Model<any> to a generic Model<T> sends tsc out of memory.
  const m: unknown = mongoose.models[name] ?? mongoose.model(name, schema, collection);
  return m as Model<T>;
}

/**
 * Builds a schema without Mongoose's type inference: inferring types from
 * these literals exhausts the TypeScript compiler. Types are declared by hand.
 */
function schema(def: Record<string, unknown>, options?: SchemaOptions): Schema {
  return new Schema(def as SchemaDefinition, options);
}

const opts = { versionKey: false } as const;
const str = { type: String };

/* ------------------------------- Experts --------------------------------- */

const PayoutSchema = schema(
  {
    method: { type: String, enum: ["upi", "bank"] },
    upiId: String,
    accountName: String,
    bankAccountEnc: String,
    bankLast4: String,
    ifsc: String,
    panEnc: String,
    panLast4: String,
    gstin: String,
    billingAddress: String,
    updatedAt: Date,
  },
  { _id: false },
);

const ExpertSchema = schema(
  {
    _id: str,
    fullName: { type: String, default: "" },
    displayName: { type: String, default: "" },
    profession: { type: String, default: "nutritionist" },
    professionOther: String,
    dateOfBirth: String,
    gender: String,
    status: { type: String, default: "draft", index: true },
    city: { type: String, default: "" },
    languages: { type: [String], default: [] },
    specialisations: { type: [String], default: [] },
    qualification: { type: String, default: "" },
    registrationNumber: String,
    yearsOfPractice: { type: String, default: "" },
    practiceName: String,
    shortBio: { type: String, default: "" },
    instagram: String,
    website: String,
    phone: { type: String, required: true, unique: true },
    email: { type: String, default: "" },
    payoutLabel: String,
    commissionPlanId: String,
    code: { type: String, unique: true, sparse: true },
    proposedCode: { type: String, index: true },
    editableUntil: Date,
    extraCodes: { type: [String], default: undefined, index: true },
    refSlug: { type: String, unique: true, sparse: true },
    emailVerifiedAt: Date,
    statusNote: String,
    rejectedAt: Date,
    statusBefore: String,
    archivedAt: { type: Date, index: true },
    archiveNote: String,
    approvedAt: Date,
    /** Approved, but the welcome message waits until their code is live in Shopify. */
    welcomeHeldAt: Date,
    /** Profile photo: where it's stored (never sent to the browser) and when it last changed. */
    photo: { type: new Schema({ fileId: Schema.Types.ObjectId, storage: Schema.Types.Mixed, contentType: String, size: Number }, { _id: false }), select: false },
    photoAt: Date,
    agreementVersion: String,
    agreementAcceptedAt: Date,
    planTerms: Schema.Types.Mixed,
    /** The expert's own wording of the agreement text, proposed during signup. */
    agreementText: Schema.Types.Mixed,
    acceptedPlan: Schema.Types.Mixed,
    consultationsOptIn: { type: Boolean, default: false },
    /** Signed up after the offer flow went live: answers "About your practice" and gets an offer from the score matrix. */
    offerFlow: Boolean,
    /** Their "About your practice" answers and the score they gave. */
    practice: Schema.Types.Mixed,
    /** What the expert wrote with "Suggest changes". */
    offerNote: String,
    /** FUYL compares the rate with actual orders three months after approval. */
    reviewDueAt: Date,
    submittedAt: Date,
    reviewNote: String,
    availability: { type: Schema.Types.Mixed, required: true },
    /** PAN and bank details. Never selected unless asked for with +payout. */
    payout: { type: PayoutSchema, select: false },
  },
  { ...opts, timestamps: true },
);

export interface PayoutDoc {
  method?: "upi" | "bank";
  upiId?: string;
  accountName?: string;
  bankAccountEnc?: string;
  bankLast4?: string;
  ifsc?: string;
  panEnc?: string;
  panLast4?: string;
  gstin?: string;
  billingAddress?: string;
  updatedAt?: Date;
}

export const ExpertModel = model<Record<string, unknown>>("Expert", ExpertSchema, "experts");

const DocumentSchema = schema(
  {
    _id: str,
    expertId: { type: String, required: true, index: true },
    type: { type: String, required: true },
    filename: String,
    contentType: String,
    size: Number,
    fileId: Schema.Types.ObjectId, // GridFS
    storage: { provider: String, publicId: String, resourceType: String }, // Cloudinary
    uploadedAt: { type: Date, default: Date.now },
    verifiedBy: String,
    verifiedAt: Date,
  },
  opts,
);
export const DocumentModel = model<Record<string, unknown>>("ExpertDocument", DocumentSchema, "expert_documents");

/* ------------------------- Agreement and plans --------------------------- */

const AgreementSchema = schema(
  {
    _id: str, // version, e.g. "v1.0"
    title: String,
    body: String,
    clauses: [{ _id: false, id: String, label: String }],
    publishedAt: Date,
  },
  opts,
);
export const AgreementModel = model<Record<string, unknown>>("Agreement", AgreementSchema, "agreements");

const AcceptanceSchema = schema(
  {
    _id: str,
    expertId: { type: String, required: true, index: true },
    version: { type: String, required: true },
    name: String,
    clauses: [String],
    /** The commission plan and its terms as accepted (a copy, so later edits don't change the record). */
    planId: String,
    planVersion: Number,
    termsVersion: Number,
    terms: String,
    /** The expert's comments on the agreement: per clause, and one overall. */
    comments: [{ _id: false, clauseId: String, label: String, text: String }],
    note: String,
    /** The expert's own wording of the agreement, when they edited it (a copy). */
    body: String,
    acceptedAt: { type: Date, default: Date.now },
    ip: String,
    userAgent: String,
  },
  opts,
);
export const AcceptanceModel = model<Record<string, unknown>>("AgreementAcceptance", AcceptanceSchema, "agreement_acceptances");

const PlanSchema = schema(
  {
    _id: str,
    name: String,
    version: { type: Number, default: 1 },
    categories: [String],
    note: String,
    terms: String,
    termsVersion: Number,
    feeType: String,
    flatFee: Number,
    ownPercent: Number,
    fuylLeadPercent: Number,
    repeat: Schema.Types.Mixed,
    products: Schema.Types.Mixed,
    customFor: { type: String, index: true },
    basePlanId: String,
    proposedAt: Date,
    adjustedAt: Date,
    /** On a plan made from "Request my offer": the rate and score it was offered with. */
    offer: Schema.Types.Mixed,
    payoutFrequency: String,
    customerDiscountPercent: Number,
    holdDays: Number,
    minPayout: Number,
  },
  opts,
);
export const PlanModel = model<Record<string, unknown>>("CommissionPlan", PlanSchema, "commission_plans");

/* ---------------------- Consultations and orders ------------------------- */

const RequestSchema = schema(
  {
    _id: str,
    visitor: {
      name: String,
      email: String,
      phone: String,
      gender: String,
      goals: [String],
      language: String,
    },
    slotStart: { type: Date, required: true, index: true },
    mode: String,
    expertId: { type: String, index: true },
    status: { type: String, required: true },
    createdAt: { type: Date, default: Date.now },
    meetLink: String,
    notes: String,
    recommendedAt: Date,
    convertedOrderId: String,
    cancelReason: String,
    holdUntil: Date,
    holdReleasedAt: Date,
    assignedAt: Date,
    confirmedAt: Date,
    outcomeAt: Date,
    proposedSlotStart: Date,
    calendarEventId: String,
    remindersSent: { type: [String], default: undefined },
    /** When the visitor was thanked and sent the expert's code (sent once). */
    thankedAt: Date,
    feedback: { rating: Number, comment: String, tags: { type: [String], default: undefined }, at: Date },
    /** The expert's name when their profile was deleted; the booking itself is kept. */
    removedExpertName: String,
    /** The visitor's FUYL Wellness Report, shared with their expert (the report itself stays in the assessment app). */
    assessment: { type: new Schema({ sharedAt: Date, takenAt: Date, wellness: Number, via: String }, { _id: false }), default: undefined },
    /** A report found by the verified phone, offered on the confirmation screen and not shared yet. */
    assessmentOffer: { type: new Schema({ ref: String, takenAt: Date, wellness: Number }, { _id: false }), select: false },
  },
  opts,
);
export const RequestModel = model<Record<string, unknown>>("ConsultationRequest", RequestSchema, "consultation_requests");

const OrderSchema = schema(
  {
    _id: str,
    storeOrderId: { type: String, unique: true },
    expertId: { type: String, index: true },
    customerFirstName: String,
    customerCity: String,
    product: String,
    units: Number,
    netValue: Number,
    grossValue: Number,
    source: String,
    isRepeat: Boolean,
    placedAt: { type: Date, index: true },
    deliveredAt: Date,
    state: String,
    paidOutIn: String,
    payoutId: { type: String, index: true },
    clawedBackIn: String,
    lines: [{ _id: false, product: String, title: String, units: Number, netValue: Number, grossValue: Number, commission: Number }],
    commission: Number,
    planId: String,
    planVersion: Number,
    rule: String,
    code: String,
    ref: String,
    /** Keyed hashes of the customer's phone, email and address (never the values). */
    customerHashes: { type: [String], index: true },
    returnedAt: Date,
  },
  opts,
);
export const OrderModel = model<Record<string, unknown>>("Order", OrderSchema, "orders");

const RecommendationSchema = schema(
  {
    _id: str,
    expertId: { type: String, index: true },
    clientName: String,
    phone: String,
    product: String,
    note: String,
    sentAt: { type: Date, default: Date.now },
    status: String,
    openedAt: Date,
    orderId: String,
  },
  opts,
);
export const RecommendationModel = model<Record<string, unknown>>("Recommendation", RecommendationSchema, "recommendations");

const ContentSchema = schema(
  {
    _id: str,
    expertId: { type: String, index: true },
    type: String,
    title: String,
    caption: String,
    tags: [String],
    permissions: { website: Boolean, instagram: Boolean, ads: Boolean },
    link: String,
    status: String,
    adminComment: String,
    publishedWhere: String,
    submittedAt: Date,
    file: { fileId: Schema.Types.ObjectId, storage: { provider: String, publicId: String, resourceType: String }, filename: String, contentType: String, size: Number },
    declaration: Boolean,
    checklist: [String],
    reviewedBy: String,
    reviewedAt: Date,
    publishedAt: Date,
  },
  opts,
);
export const ContentModel = model<Record<string, unknown>>("ContentItem", ContentSchema, "content_items");

/* -------------------------- Auth and audit ------------------------------- */

const OtpSchema = schema(
  {
    _id: str, // `${purpose}:${phone}`
    codeHash: String,
    attempts: { type: Number, default: 0 },
    sentAt: Date,
    expiresAt: { type: Date, required: true },
  },
  opts,
);
OtpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const OtpModel = model<{ _id: string; codeHash: string; attempts: number; sentAt: Date; expiresAt: Date }>("Otp", OtpSchema, "otps");

const SessionSchema = schema(
  {
    _id: str, // sha256(token)
    expertId: { type: String, required: true, index: true },
    createdAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true },
    ip: String,
    userAgent: String,
  },
  opts,
);
SessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const SessionModel = model<{ _id: string; expertId: string; createdAt: Date; expiresAt: Date; ip?: string; userAgent?: string }>(
  "Session",
  SessionSchema,
  "sessions",
);

const AuditSchema = schema(
  {
    _id: str,
    actor: String,
    action: { type: String, index: true },
    object: String,
    before: Schema.Types.Mixed,
    after: Schema.Types.Mixed,
    ip: String,
    at: { type: Date, default: Date.now, index: true },
  },
  opts,
);
export const AuditModel = model<Record<string, unknown>>("AuditLog", AuditSchema, "audit_log");

/* ----------------------- Shopify discount codes -------------------------- */

const DiscountCodeSchema = schema(
  {
    _id: str, // the code, e.g. "ANANYA10"
    expertId: { type: String, index: true },
    shopifyId: String,
    percent: Number,
    active: Boolean,
    /** synced | failed | not_configured */
    status: { type: String, index: true },
    error: String,
    attempts: { type: Number, default: 0 },
    syncedAt: Date,
    updatedAt: Date,
  },
  opts,
);
export const DiscountCodeModel = model<Record<string, unknown>>("DiscountCode", DiscountCodeSchema, "discount_codes");

/* -------------------------------- Support -------------------------------- */

const SupportSchema = schema(
  {
    _id: str,
    ref: { type: String, required: true, unique: true },
    category: String,
    message: String,
    name: String,
    email: { type: String, index: true },
    phone: String,
    requestId: { type: String, index: true },
    expertId: String,
    slotStart: Date,
    status: { type: String, default: "open", index: true },
    urgent: { type: Boolean, default: false },
    fromExpert: Boolean,
    topic: String,
    createdAt: { type: Date, default: Date.now, index: true },
    updatedAt: { type: Date, default: Date.now },
    resolvedAt: Date,
    ip: String,
    thread: { type: [Schema.Types.Mixed], default: [] },
  },
  opts,
);
export const SupportModel = model<Record<string, unknown>>("SupportRequest", SupportSchema, "support_requests");

/* ------------------------------- Payouts --------------------------------- */

const PayoutSchema2 = schema(
  {
    _id: str,
    batchId: { type: String, index: true },
    period: String,
    expertId: { type: String, index: true },
    expertName: String,
    orderIds: [String],
    gross: Number,
    tds: Number,
    net: Number,
    financialYear: String,
    method: String,
    payoutLabel: String,
    /** Where to pay, copied when the batch is prepared so the bank file matches what the batch shows. Hidden by default. */
    payTo: { type: { method: String, upiId: String, accountName: String, bankAccountEnc: String, bankLast4: String, ifsc: String }, select: false },
    status: { type: String, index: true },
    utr: String,
    paidAt: Date,
    failureReason: String,
  },
  opts,
);
export const PayoutModel = model<Record<string, unknown>>("Payout", PayoutSchema2, "payouts");

const BatchSchema = schema(
  {
    _id: str,
    period: { type: String, index: true },
    status: String,
    createdAt: Date,
    createdBy: String,
    approvedAt: Date,
    approvedBy: String,
    gross: Number,
    tds: Number,
    net: Number,
    count: Number,
    skipped: Schema.Types.Mixed,
    /** Set while the batch is draft or approved; the unique index allows only one open batch at a time. */
    open: Boolean,
  },
  opts,
);
BatchSchema.index({ open: 1 }, { unique: true, partialFilterExpression: { open: true } });
export const BatchModel = model<Record<string, unknown>>("PayoutBatch", BatchSchema, "payout_batches");

/* --------------------------- Plans: history ------------------------------ */

const PlanVersionSchema = schema(
  { _id: str, planId: { type: String, index: true }, version: Number, plan: Schema.Types.Mixed, changedBy: String, changedAt: Date },
  opts,
);
export const PlanVersionModel = model<Record<string, unknown>>("PlanVersion", PlanVersionSchema, "commission_plan_versions");

/* -------------------------------- Admin ---------------------------------- */

const AdminSchema = schema(
  {
    _id: str,
    name: String,
    phone: { type: String, required: true, unique: true },
    email: String,
    role: { type: String, default: "admin" },
    active: { type: Boolean, default: true },
  },
  { ...opts, timestamps: true },
);
export const AdminModel = model<Record<string, unknown>>("AdminUser", AdminSchema, "admin_users");

const AdminSessionSchema = schema(
  {
    _id: str, // sha256(token)
    adminId: { type: String, required: true, index: true },
    createdAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true },
    ip: String,
    userAgent: String,
  },
  opts,
);
AdminSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const AdminSessionModel = model<{ _id: string; adminId: string; createdAt: Date; expiresAt: Date }>("AdminSession", AdminSessionSchema, "admin_sessions");

/* ----------------------- Messages and settings --------------------------- */

const TemplateSchema = schema(
  {
    _id: str, // key, e.g. "visitor.request_received.whatsapp"
    channel: String,
    description: String,
    providerName: String,
    language: String,
    subject: String,
    body: String,
    params: [String],
    updatedAt: Date,
    updatedBy: String,
  },
  opts,
);
export const TemplateModel = model<Record<string, unknown>>("MessageTemplate", TemplateSchema, "message_templates");

const NotificationSchema = schema(
  {
    _id: str,
    templateId: String,
    channel: String,
    recipient: String,
    vars: Schema.Types.Mixed,
    requestId: { type: String, index: true },
    expertId: { type: String, index: true },
    replyTo: String,
    status: { type: String, index: true },
    error: String,
    attempts: { type: Number, default: 0 },
    providerId: { type: String, index: { sparse: true } },
    createdAt: { type: Date, default: Date.now, index: true },
    sentAt: Date,
    /** WhatsApp delivery reported by Meta's webhook: delivered, then read. */
    delivery: String,
    deliveredAt: Date,
    readAt: Date,
    /** Incoming WhatsApp replies (status "received"): what they wrote and their WhatsApp name. */
    text: String,
    senderName: String,
  },
  opts,
);
export const NotificationModel = model<Record<string, unknown>>("Notification", NotificationSchema, "notifications");

/** "How it works" content the FUYL team publishes for experts: videos, pictures, flowcharts, PDFs and questions. */
const GuideItemSchema = schema(
  {
    _id: str,
    kind: { type: String, required: true },
    title: { type: String, default: "" },
    /** "90 seconds" for videos; shown under the title. */
    duration: String,
    /** The caption under a picture, or a question's answer. */
    body: String,
    youtubeUrl: String,
    /** A video uploaded straight to Cloudinary (public, unguessable URL). */
    videoUrl: String,
    /** An image, flowchart or PDF kept with the app's other files. */
    file: { type: new Schema({ fileId: Schema.Types.ObjectId, storage: Schema.Types.Mixed, contentType: String, size: Number, filename: String }, { _id: false }), select: false },
    contentType: String,
    audience: { type: String, default: "all" },
    order: { type: Number, default: 0, index: true },
    live: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now },
    updatedBy: String,
  },
  opts,
);
export const GuideItemModel = model<Record<string, unknown>>("GuideItem", GuideItemSchema, "guide_items");

const SettingsSchema = schema({ _id: str, value: Schema.Types.Mixed, updatedAt: Date, updatedBy: String }, opts);
export const SettingsModel = model<{ _id: string; value: Record<string, unknown>; updatedAt?: Date; updatedBy?: string }>("Settings", SettingsSchema, "settings");

/** One-time links: email verification and "accept the new time". Only the token's hash is stored. */
const TokenSchema = schema(
  { _id: str, kind: String, subjectId: String, data: Schema.Types.Mixed, expiresAt: { type: Date, required: true }, usedAt: Date },
  opts,
);
TokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const TokenModel = model<{ _id: string; kind: string; subjectId: string; data?: Record<string, unknown>; expiresAt: Date; usedAt?: Date }>("Token", TokenSchema, "tokens");

/** Webhook deliveries already processed, so retries are ignored. */
const WebhookEventSchema = schema({ _id: str, source: String, topic: String, receivedAt: { type: Date, default: Date.now } }, opts);
WebhookEventSchema.index({ receivedAt: 1 }, { expireAfterSeconds: 30 * 86_400 });
export const WebhookEventModel = model<{ _id: string; source: string; topic: string; receivedAt: Date }>("WebhookEvent", WebhookEventSchema, "webhook_events");

/** Shared request counters for rate limits (fixed window); documents expire with their window. */
const RateLimitSchema = schema({ _id: str, count: { type: Number, default: 0 }, expiresAt: { type: Date, required: true } }, opts);
RateLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const RateLimitModel = model<{ _id: string; count: number; expiresAt: Date }>("RateLimit", RateLimitSchema, "rate_limits");

/* ---------------------------- Bulk WhatsApp ------------------------------ */

/** One bulk WhatsApp send from an uploaded list, with an approved Meta template. */
const BroadcastSchema = schema(
  {
    _id: str,
    name: String,
    templateName: String,
    language: String,
    category: String,
    /** The template's body as approved, kept for the record. */
    body: String,
    total: { type: Number, default: 0 },
    /** Left out before sending: opted out (STOP), invalid numbers, duplicates. */
    skipped: { optedOut: Number, invalid: Number, duplicate: Number },
    status: { type: String, index: true },
    createdBy: String,
    createdByName: String,
    createdAt: { type: Date, default: Date.now, index: true },
    finishedAt: Date,
  },
  opts,
);
export const BroadcastModel = model<Record<string, unknown>>("Broadcast", BroadcastSchema, "broadcasts");

const BroadcastRecipientSchema = schema(
  {
    _id: str,
    broadcastId: { type: String, required: true },
    phone: String,
    name: String,
    vars: [String],
    /** queued, sending, sent, logged (development), failed or cancelled. */
    status: String,
    error: String,
    providerId: { type: String, index: { sparse: true } },
    claimedAt: Date,
    sentAt: Date,
    /** From Meta's delivery webhook. */
    delivery: String,
    deliveredAt: Date,
    readAt: Date,
  },
  opts,
);
BroadcastRecipientSchema.index({ broadcastId: 1, status: 1 });
export const BroadcastRecipientModel = model<Record<string, unknown>>("BroadcastRecipient", BroadcastRecipientSchema, "broadcast_recipients");

/** People who replied STOP: never included in a bulk send again. */
const WhatsAppOptOutSchema = schema({ _id: str, at: { type: Date, default: Date.now }, text: String }, opts);
export const WhatsAppOptOutModel = model<{ _id: string; at: Date; text?: string }>("WhatsAppOptOut", WhatsAppOptOutSchema, "whatsapp_opt_outs");
