import type { PracticeAnswers, PracticeQuestionId } from "@/lib/score";
import type { ProductId } from "../products";
/**
 * Core domain types for the FUYL Expert Partner Portal.
 * Mirrors the "Core data model" section of the Product Spec v1.
 */

export type Profession =
  | "nutritionist"
  | "dietitian"
  | "doctor"
  | "gym_trainer"
  | "yoga_instructor"
  | "life_coach"
  /** Any other health or wellness practice; the expert names it in professionOther. */
  | "other";

export type ExpertGender = "female" | "male" | "other" | "unspecified";

export type ExpertStatus =
  | "draft"
  | "under_review"
  | "changes_requested"
  | "active"
  | "paused"
  | "suspended";

/** "HH:MM", 24-hour, IST. */
export type ClockTime = string;
/** "YYYY-MM-DD", a calendar date in IST. */
export type IsoDate = string;

export interface TimeWindow {
  start: ClockTime;
  end: ClockTime;
}

/** 0 = Sunday … 6 = Saturday, as Date#getUTCDay. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type WeeklySchedule = Record<Weekday, TimeWindow[]>;

export type DateOverride =
  | { id: string; from: IsoDate; to: IsoDate; kind: "blocked"; note?: string }
  | { id: string; from: IsoDate; to: IsoDate; kind: "extra"; windows: TimeWindow[]; note?: string };

export interface BookingRules {
  /** Free Consultations are always 20 minutes. */
  slotMinutes: number;
  bufferMinutes: 0 | 5 | 10;
  maxPerDay: number;
  minNoticeHours: number;
  horizonDays: number;
}

export interface Availability {
  acceptingConsultations: boolean;
  weekly: WeeklySchedule;
  overrides: DateOverride[];
  rules: BookingRules;
}

export type FeeType = "flat" | "percent" | "flat_plus_percent";
export type RepeatRule =
  | { kind: "same" }
  /** One time: only the customer's first order earns. */
  | { kind: "first_only" }
  /** Older plans only; no longer offered. */
  | { kind: "reduced"; percent: number }
  /** For a set time: repeat orders earn for N months after the customer's first order. */
  | { kind: "none_after"; months: number };

/** One product's commercials within a plan. */
export interface ProductTerms {
  product: ProductId;
  /** Flat fee (₹ per unit sold) or % of the line's value. */
  feeType: "flat" | "percent";
  /** On every customer order (code, link or FUYL Free Consultation lead): ₹ per unit or %. */
  own: number;
  /** Older plans had a separate FUYL-lead rate. Now always equal to `own` and not used for commission. */
  fuylLead: number;
  repeat: RepeatRule;
  /** Orders earn only when the customer applied the expert's discount code (FUYL consultation leads are matched by phone or email instead). */
  codeRequired: boolean;
}

export interface CommissionPlan {
  id: string;
  name: string;
  /** Bumped on every edit. Orders keep the version their commission was worked out with. */
  version: number;
  /** Professions this plan is the default for at signup. */
  categories: Profession[];
  /** Shown instead of rates when the plan isn't a per-order commission (doctors). */
  note?: string;
  /** The plan's own terms and conditions, accepted with the partner agreement. */
  terms?: string;
  /** Goes up only when `terms` changes, so experts re-accept only then. */
  termsVersion?: number;
  /** Product-wise commercials. Older plans without it are read through planProducts(). */
  products?: ProductTerms[];
  /** Set on a plan made for one expert ("Adjust for this expert"); never a profession's default. */
  customFor?: string;
  /** On a plan for one expert: the profession plan it was copied from, to show what changed. */
  basePlanId?: string;
  /** On a plan for one expert: when the expert last changed it themselves (their proposal for FUYL to review). */
  proposedAt?: string;
  /** On a plan for one expert: when FUYL last changed it from the expert's profile (they accept it again before approval). */
  adjustedAt?: string;
  /** On a plan made from "Request my offer": the rate per box and score it was offered with. */
  offer?: { rate: number; score: number; matrixVersion: number; at: string };
  /** How often payouts run. Monthly for now. */
  payoutFrequency?: "monthly";
  /** Older single-product fields, kept in step with the FUYL Complete+ block. */
  feeType: FeeType;
  flatFee: number;
  /** % on expert-sourced orders (own clients via code or link). */
  ownPercent: number;
  /** % on FUYL-sourced orders (Free Consultation leads). */
  fuylLeadPercent: number;
  repeat: RepeatRule;
  customerDiscountPercent: number;
  /** Buffer after delivery before commission is approved (7, 10 or 15 days). */
  holdDays: number;
  minPayout: number;
}

/** "About your practice": the option picked per question, where to see their work, and the score it gave. */
export interface Practice {
  answers: PracticeAnswers;
  /** The answers as the expert saw them, kept in case the matrix's wording changes later. */
  labels: Record<PracticeQuestionId, string>;
  workLink: string;
  score: number;
  rate: number;
  breakdown: Record<PracticeQuestionId, number>;
  matrixVersion: number;
  answeredAt: string;
}

export interface Expert {
  id: string;
  fullName: string;
  displayName: string;
  profession: Profession;
  /** What the expert calls their practice when profession is "other", e.g. "Physiotherapist". */
  professionOther?: string;
  status: ExpertStatus;
  /** YYYY-MM-DD. */
  dateOfBirth?: string;
  gender?: ExpertGender;
  city: string;
  languages: string[];
  specialisations: string[];
  qualification: string;
  registrationNumber?: string;
  yearsOfPractice: string;
  practiceName?: string;
  shortBio: string;
  instagram?: string;
  website?: string;
  /** E.164, verified by OTP at login. */
  phone: string;
  email: string;
  /** Masked payout destination for display, e.g. "UPI ananya@okbank" or "Bank ••••4321". */
  payoutLabel?: string;
  /** Their default plan until FUYL adjusts or confirms it at approval. */
  commissionPlanId?: string;
  /** Live once FUYL approves the expert (Shopify needs it then). */
  code?: string;
  /** FUYL opened the locked profile and payout details for edits until then (after a query). */
  editableUntil?: string;
  /** Made automatically when the profile is created (FE + profession + name + discount); becomes `code` at approval. */
  proposedCode?: string;
  /** Extra campaign codes FUYL created for this expert; all credit them. */
  extraCodes?: string[];
  refSlug?: string;
  emailVerifiedAt?: string;
  /** FUYL's reason when paused or suspended. */
  statusNote?: string;
  /** Set when FUYL turned the application down (status "suspended" without ever being approved). */
  rejectedAt?: string;
  /** The status before FUYL suspended them, so an application can be restored to where it was. */
  statusBefore?: ExpertStatus;
  /** Hidden from the lists and unable to sign in, until FUYL restores them. */
  archivedAt?: string;
  archiveNote?: string;
  approvedAt?: string;
  /** Approved, but the welcome message waits until their code is live in Shopify. */
  welcomeHeldAt?: string;
  /** When the profile photo was last uploaded (the image itself is served from /api/photo). */
  photoAt?: string;
  agreementVersion?: string;
  agreementAcceptedAt?: string;
  /** The plan terms the expert last accepted. */
  planTerms?: { planId: string; termsVersion: number; acceptedAt: string };
  /** The commission plan and version the expert last accepted with the agreement. */
  acceptedPlan?: { id: string; version: number };
  /** The expert's own wording of the agreement text (key clauses stay FUYL's), based on one published version. */
  agreementText?: { body: string; basedOn: string; editedAt: string };
  consultationsOptIn: boolean;
  /** Signed up after the offer flow went live: answers "About your practice" and gets an offer from the score matrix. */
  offerFlow?: boolean;
  /** Their "About your practice" answers and the score they gave. */
  practice?: Practice;
  /** What the expert wrote with "Suggest changes". */
  offerNote?: string;
  /** FUYL compares the rate with actual orders three months after approval. */
  reviewDueAt?: string;
  submittedAt?: string;
  /** FUYL's note when status is changes_requested. */
  reviewNote?: string;
  availability: Availability;
}

/** An expert who has been approved: code, link and plan exist. */
export type ActiveExpert = Expert & { commissionPlanId: string; code: string; refSlug: string };

/** "cheque" is no longer asked for; it stays only so older uploads still display. */
export type DocumentType = "degree" | "registration" | "pan" | "aadhaar" | "cheque" | "other";

export interface ExpertDocument {
  id: string;
  expertId: string;
  type: DocumentType;
  filename: string;
  contentType: string;
  size: number;
  uploadedAt: string;
  verifiedAt?: string;
  verifiedBy?: string;
}

export type ConsultationStatus =
  | "requested"
  | "confirmed"
  | "rescheduled"
  | "reassigned"
  | "cancelled"
  | "completed"
  | "no_show";

export type Goal =
  | "energy"
  | "gut_health"
  | "weight"
  | "fitness_recovery"
  | "immunity"
  | "skin_hair"
  | "stress_sleep"
  | "general_wellness";

export interface ConsultationRequest {
  id: string;
  visitor: {
    name: string;
    email: string;
    phone: string;
    gender: "female" | "male" | "unspecified";
    goals: Goal[];
    language: string;
  };
  /** ISO instant (UTC) the 20-minute slot starts. */
  slotStart: string;
  mode: "video" | "phone";
  expertId?: string;
  status: ConsultationStatus;
  createdAt: string;
  meetLink?: string;
  notes?: string;
  recommendedAt?: string;
  /** Set when the visitor ordered within the attribution window. */
  convertedOrderId?: string;
  cancelReason?: string;
  /** Unconfirmed requests hold their slot until then; after it the slot is released and admin alerted. */
  holdUntil?: string;
  holdReleasedAt?: string;
  assignedAt?: string;
  confirmedAt?: string;
  outcomeAt?: string;
  /** A new time FUYL offered; the visitor accepts it from a link. */
  proposedSlotStart?: string;
  calendarEventId?: string;
  remindersSent?: string[];
  /** The visitor's rating after a completed call. */
  feedback?: { rating: number; comment?: string; tags?: string[]; at: string };
  /** The expert's name when their profile was deleted; the booking itself is kept. */
  removedExpertName?: string;
  /** The visitor's FUYL Wellness Report, shared with the expert: from the report's button ("link") or found by phone ("phone"). */
  assessment?: { sharedAt: string; takenAt: string; wellness: number; via: "link" | "phone" };
}

export type OrderSource = "code" | "link" | "fuyl_lead";
export type OrderState = "placed" | "delivered" | "returned";

export interface Order {
  id: string;
  storeOrderId: string;
  expertId: string;
  customerFirstName: string;
  customerCity: string;
  product: string;
  units: number;
  /** What the customer paid for the products: after discount, excluding GST and shipping. Used to tell a full refund from a partial one. */
  netValue: number;
  /** % commission base: the products' price before any discount (prices include GST). Older orders have none and used netValue. */
  grossValue?: number;
  source: OrderSource;
  isRepeat: boolean;
  placedAt: string;
  deliveredAt?: string;
  state: OrderState;
  /** Payout id once paid. */
  paidOutIn?: string;
  /** Payout id the order is reserved for while a batch is in progress. */
  payoutId?: string;
  /** Returned after it was paid: the commission is deducted in this payout. */
  clawedBackIn?: string;
  /** Per product: units, value and the commission each earned. Older orders have none. */
  lines?: OrderLine[];
  /** Commission frozen at attribution with the plan version then in force. */
  commission?: number;
  planId?: string;
  planVersion?: number;
  /** Which attribution rule credited the expert (code, link, consultation_lead, repeat, manual). */
  rule?: AttributionRule;
  code?: string;
  ref?: string;
}

export interface OrderLine {
  /** Undefined for a product no plan pays on. */
  product?: ProductId;
  title: string;
  units: number;
  /** This line's share of what the customer paid (after discount, excluding GST). */
  netValue: number;
  /** This line's price before any discount: units × unit price. The base for % commission. */
  grossValue?: number;
  commission: number;
}

export type AttributionRule = "code" | "link" | "consultation_lead" | "repeat" | "manual" | "self_order_blocked" | "none";

/* ------------------------------- Payouts --------------------------------- */

export type PayoutStatus = "draft" | "approved" | "paid" | "failed";

export interface Payout {
  id: string;
  batchId: string;
  /** "YYYY-MM": the month the batch was run. */
  period: string;
  expertId: string;
  expertName: string;
  orderIds: string[];
  gross: number;
  tds: number;
  net: number;
  method?: "upi" | "bank";
  payoutLabel?: string;
  status: PayoutStatus;
  utr?: string;
  paidAt?: string;
  failureReason?: string;
}

/** "closed": finished with nothing paid (every payout failed, or nobody was due). */
export type BatchStatus = "draft" | "approved" | "paid" | "closed";

export interface PayoutBatch {
  id: string;
  period: string;
  status: BatchStatus;
  createdAt: string;
  createdBy: string;
  approvedAt?: string;
  approvedBy?: string;
  gross: number;
  tds: number;
  net: number;
  count: number;
  /** Experts left out of this batch and why (below minimum, agreement outdated, no payout details). */
  skipped: { expertId: string; name: string; reason: string; amount: number }[];
}

/* ------------------------------- Admin ----------------------------------- */

export type AdminRole = "admin" | "super_admin";

export interface AdminUser {
  id: string;
  name: string;
  phone: string;
  email?: string;
  role: AdminRole;
  active: boolean;
}

export type Channel = "whatsapp" | "email";

/** A message template. WhatsApp ones name a template pre-approved with Meta. */
export interface MessageTemplate {
  id: string;
  channel: Channel;
  description: string;
  /** WhatsApp: approved template name and language at the provider. */
  providerName?: string;
  language?: string;
  subject?: string;
  /** Body with {{variables}}. For WhatsApp, `params` lists the variables in template order. */
  body: string;
  params: string[];
  updatedAt?: string;
}

export type NotificationStatus = "sent" | "logged" | "failed" | "received";

export interface NotificationRecord {
  id: string;
  templateId: string;
  channel: Channel;
  recipient: string;
  requestId?: string;
  expertId?: string;
  status: NotificationStatus;
  error?: string;
  attempts: number;
  createdAt: string;
  sentAt?: string;
  delivery?: "delivered" | "read";
  text?: string;
  senderName?: string;
}

/** Programme settings FUYL can change without a release (the spec's open decisions). */
export interface Settings {
  holdHours: number;
  confirmWithin: string;
  attributionDays: number;
  tdsPercent: number;
  /** TDS applies once an expert's commission in the financial year passes this. */
  tdsThreshold: number;
  payoutDay: number;
  adminAlertEmail?: string;
  adminAlertPhone?: string;
  /** Where customer help requests go, and where their replies come back. */
  supportEmail: string;
  /** Promised in the acknowledgement email, e.g. "1 working day". */
  supportReplyWithin: string;
  /** Create and update expert codes in Shopify automatically. Off: the FUYL team creates them by hand. */
  shopifyAutoCodes: boolean;
  /** "Message us on WhatsApp" on How it works opens this number (E.164). Hidden when empty. */
  supportWhatsapp?: string;
  /** Experts see the comments customers leave after a consultation, not just their average rating. */
  expertsSeeFeedbackComments: boolean;
}

export type SupportCategory = "cant_join" | "expert_no_show" | "change_time" | "no_confirmation" | "products" | "other" | "expert_query";
export type SupportStatus = "open" | "in_progress" | "resolved";

/** One line in a help request's history: an internal note, a reply emailed to the customer, or a status change. */
export interface SupportEntry {
  at: string;
  /** Admin id, or "customer". */
  by: string;
  byName?: string;
  kind: "note" | "reply" | "status";
  text: string;
}

/** A customer's help request from /help. */
export interface SupportRequest {
  id: string;
  /** Shown to the customer, e.g. "FUYL-7K3Q9M". */
  ref: string;
  category: SupportCategory;
  message: string;
  name: string;
  email: string;
  phone?: string;
  /** The consultation it's about, when the customer came from a booking link. */
  requestId?: string;
  expertId?: string;
  slotStart?: string;
  status: SupportStatus;
  /** Can't join / expert didn't join, around the call time. */
  urgent: boolean;
  /** Raised by an approved expert from their portal ("Raise a query"); expertId is theirs. */
  fromExpert?: boolean;
  /** For expert queries: what it's about, e.g. "Payout details". */
  topic?: string;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string;
  thread: SupportEntry[];
}

export type CommissionStatus = "pending" | "approved" | "reversed" | "paid";

export type RecommendationStatus = "sent" | "opened" | "ordered";

export interface Recommendation {
  id: string;
  expertId: string;
  clientName: string;
  phone: string;
  product: string;
  note?: string;
  sentAt: string;
  status: RecommendationStatus;
}

export type ContentType = "video" | "image" | "carousel" | "article" | "tip" | "testimonial";
export type ContentStatus =
  | "submitted"
  | "in_review"
  | "changes_requested"
  | "approved"
  | "published"
  | "archived";

export interface ContentItem {
  id: string;
  expertId: string;
  type: ContentType;
  title: string;
  caption: string;
  tags: string[];
  permissions: { website: boolean; instagram: boolean; ads: boolean };
  link?: string;
  status: ContentStatus;
  adminComment?: string;
  publishedWhere?: string;
  submittedAt: string;
  file?: { filename: string; contentType: string; size: number };
  /** Claims checklist items the reviewer ticked. */
  checklist?: string[];
  reviewedBy?: string;
  reviewedAt?: string;
  publishedAt?: string;
}

export type GuideKind = "video" | "image" | "flowchart" | "pdf" | "faq";
export type GuideAudience = "all" | "applicants" | "active";
/** "How it works" content. Files are served from /api/guide/[id]; videos play from videoUrl or YouTube. */
export interface GuideItem {
  id: string;
  kind: GuideKind;
  title: string;
  duration?: string;
  /** The caption under a picture, or a question's answer. */
  body?: string;
  youtubeUrl?: string;
  videoUrl?: string;
  contentType?: string;
  audience: GuideAudience;
  order: number;
  live: boolean;
  createdAt: string;
}
