import type { MessageTemplate } from "@/lib/domain/types";
import { variablesOf } from "@/lib/templates";

/**
 * Default message templates (spec "Notifications"). FUYL edits them in
 * Admin → Templates; these are used until then. WhatsApp templates must be
 * pre-approved with Meta under `providerName`, with body variables in the
 * order of `params`.
 */
type Def = Omit<MessageTemplate, "id" | "params" | "channel"> & { params?: string[] };

const wa = (d: Def) => ({ ...d, channel: "whatsapp" as const, language: d.language ?? "en" });
const em = (d: Def) => ({ ...d, channel: "email" as const });

const DEFS: Record<string, ReturnType<typeof wa> | ReturnType<typeof em>> = {
  /* ---------------------------- Codes and links --------------------------- */
  "otp.whatsapp": wa({
    description: "One-time code for sign-in, agreement acceptance and booking (authentication template)",
    providerName: "fuyl_otp",
    body: "{{code}} is your FUYL verification code. It expires in 10 minutes. Do not share it.",
    params: ["code"],
  }),
  "expert.verify_email.email": em({
    description: "Expert: confirm email address",
    subject: "Confirm your email for FUYL Experts",
    body: "Hi {{name}},\n\nPlease confirm this is your email address by opening the link below. It works for 48 hours.\n\n{{verifyLink}}\n\nIf you didn't sign up as a FUYL expert, ignore this email.\n\nTeam FUYL",
  }),

  /* ------------------------------- Visitor -------------------------------- */
  "visitor.request_received.whatsapp": wa({
    description: "Visitor: request received, pending confirmation",
    providerName: "fuyl_consult_received",
    body: "Hi {{name}}, we've received your request for a free FUYL consultation on {{date}} at {{time}} IST. We'll confirm your expert within {{confirmWithin}}.\n\nTeam FUYL",
    params: ["name", "date", "time", "confirmWithin"],
  }),
  "visitor.request_received.email": em({
    description: "Visitor: request received, pending confirmation",
    subject: "We've received your FUYL Free Consultation request",
    body: "Hi {{name}},\n\nThanks for booking a Free Consultation for {{date}} at {{time}} IST. We're matching you with an expert and will confirm within {{confirmWithin}}.\n\nBefore your call, take the free FUYL assessment (about 5 minutes): {{assessmentLink}}\nKeep your report handy. It helps your expert understand you and give clearer advice.\n\nNeed help? {{helpLink}}\n\nTeam FUYL",
  }),
  "visitor.confirmed.whatsapp": wa({
    description: "Visitor: consultation confirmed with expert and link",
    providerName: "fuyl_consult_confirmed",
    body: "Hi {{name}}, your free FUYL consultation with {{expertName}} is confirmed for {{date}} at {{time}} IST.\n\nHow to join: {{meetLink}}\n\nSee you then. Team FUYL",
    params: ["name", "expertName", "date", "time", "meetLink"],
  }),
  "visitor.confirmed.email": em({
    description: "Visitor: consultation confirmed with expert and link",
    subject: "Confirmed: your FUYL Free Consultation on {{date}}",
    body: "Hi {{name}},\n\nYour 20-minute Free Consultation with {{expertName}} is confirmed for {{date}} at {{time}} IST.\n\nJoin: {{meetLink}}\n\n{{inviteLine}}\n\nHaven't taken the FUYL assessment yet? Take it before the call and keep your report ready: {{assessmentLink}}\n\nNeed help? {{helpLink}}\n\nTeam FUYL",
  }),
  "visitor.new_time.whatsapp": wa({
    description: "Visitor: FUYL proposes a new time, with accept link",
    providerName: "fuyl_consult_new_time",
    body: "Hi {{name}}, your expert can't make {{oldTime}}. Could you do {{date}} at {{time}} IST instead?\n\nAccept or decline the new time here: {{acceptLink}}\n\nTeam FUYL",
    params: ["name", "oldTime", "date", "time", "acceptLink"],
  }),
  "visitor.new_time.email": em({
    description: "Visitor: FUYL proposes a new time, with accept link",
    subject: "A new time for your FUYL Free Consultation",
    body: "Hi {{name}},\n\nYour expert can't make {{oldTime}}. Can you do {{date}} at {{time}} IST instead?\n\nAccept or decline here: {{acceptLink}}\n\nNeed help? {{helpLink}}\n\nTeam FUYL",
  }),
  "visitor.reminder_24h.whatsapp": wa({
    description: "Visitor: reminder 24 hours before",
    providerName: "fuyl_consult_reminder_day",
    body: "Hi {{name}}, a reminder that your free FUYL consultation with {{expertName}} is tomorrow, {{date}}, at {{time}} IST.\n\nHow to join: {{meetLink}}\n\nTeam FUYL",
    params: ["name", "expertName", "date", "time", "meetLink"],
  }),
  "visitor.reminder_1h.whatsapp": wa({
    description: "Visitor: reminder 1 hour before",
    providerName: "fuyl_consult_reminder_hour",
    body: "Hi {{name}}, your free FUYL consultation with {{expertName}} starts at {{time}} IST, in about an hour.\n\nHow to join: {{meetLink}}\n\nTeam FUYL",
    params: ["name", "expertName", "time", "meetLink"],
  }),
  "visitor.reminder_1h.email": em({
    description: "Visitor: reminder 1 hour before",
    subject: "Starting soon: your FUYL Free Consultation at {{time}}",
    body: "Hi {{name}},\n\nYour Free Consultation with {{expertName}} starts at {{time}} IST.\n\nJoin: {{meetLink}}\n\nNeed help? {{helpLink}}\n\nTeam FUYL",
  }),
  "visitor.cancelled.whatsapp": wa({
    description: "Visitor: consultation cancelled",
    providerName: "fuyl_consult_cancelled",
    body: "Hi {{name}}, sorry, we couldn't arrange your free FUYL consultation on {{date}} at {{time}} IST.\n\nReason: {{reason}}\n\nYou can book another time here: {{bookLink}}\n\nTeam FUYL",
    params: ["name", "date", "time", "reason", "bookLink"],
  }),
  "visitor.cancelled.email": em({
    description: "Visitor: consultation cancelled",
    subject: "Your FUYL Free Consultation on {{date}} is cancelled",
    body: "Hi {{name}},\n\nSorry, we couldn't arrange your Free Consultation on {{date}} at {{time}} IST. {{reason}}\n\nBook another time: {{bookLink}}\n\nNeed help? {{helpLink}}\n\nTeam FUYL",
  }),
  "visitor.feedback.whatsapp": wa({
    description: "Visitor: after the consultation, feedback and the expert's code and link",
    providerName: "fuyl_consult_feedback",
    body: "Thanks for speaking with {{expertName}} today, {{name}}!\n\nTell us how your consultation went: {{feedbackLink}}\n\nYour expert's code {{code}} gives you {{discount}}% off FUYL Complete+: {{link}}\n\nTeam FUYL",
    params: ["expertName", "name", "feedbackLink", "code", "discount", "link"],
  }),
  "visitor.feedback_ask.whatsapp": wa({
    description: "Visitor: asks for a rating (a day later if they haven't rated, or after the call when the expert has no live code yet)",
    providerName: "fuyl_consult_feedback_ask",
    body: "Hi {{name}}, how was your free consultation with {{expertName}}?\n\nPlease rate your call. It takes a few seconds: {{feedbackLink}}\n\nTeam FUYL",
    params: ["name", "expertName", "feedbackLink"],
  }),

  /* ------------------------------- Expert --------------------------------- */
  "expert.confirmed.whatsapp": wa({
    description: "Expert: consultation confirmed",
    providerName: "fuyl_expert_consult_confirmed",
    body: "Hi {{name}}, a free consultation is confirmed for you.\n\nClient: {{visitorName}}\nGoals: {{goals}}\nLanguage: {{language}}\nWhen: {{date}} at {{time}} IST\nHow to join: {{meetLink}}\n\nAfter the call, log the outcome in your FUYL portal.\n\nTeam FUYL",
    params: ["name", "visitorName", "goals", "language", "date", "time", "meetLink"],
  }),
  "expert.confirmed.email": em({
    description: "Expert: consultation confirmed",
    subject: "Confirmed: Free Consultation with {{visitorName}} on {{date}}",
    body: "Hi {{name}},\n\nYou have a Free Consultation with {{visitorName}} on {{date}} at {{time}} IST.\nGoals: {{goals}}. Language: {{language}}.\nJoin: {{meetLink}}\n\nAfter the call, log the outcome in your portal: {{portalLink}}\n\nTeam FUYL",
  }),
  "expert.reminder_24h.whatsapp": wa({
    description: "Expert: reminder 24 hours before",
    providerName: "fuyl_expert_reminder_day",
    body: "Hi {{name}}, a reminder that tomorrow at {{time}} IST you have a free consultation with {{visitorName}}.\n\nHow to join: {{meetLink}}\n\nTeam FUYL",
    params: ["name", "time", "visitorName", "meetLink"],
  }),
  "expert.reminder_1h.whatsapp": wa({
    description: "Expert: reminder 1 hour before",
    providerName: "fuyl_expert_reminder_hour",
    body: "Hi {{name}}, your free consultation with {{visitorName}} starts at {{time}} IST, in about an hour.\n\nHow to join: {{meetLink}}\n\nTeam FUYL",
    params: ["name", "visitorName", "time", "meetLink"],
  }),
  "expert.cancelled.whatsapp": wa({
    description: "Expert: consultation cancelled or moved to another expert",
    providerName: "fuyl_expert_consult_cancelled",
    body: "Hi {{name}}, the free consultation with {{visitorName}} on {{date}} at {{time}} IST is no longer on your schedule.\n\nReason: {{reason}}\n\nTeam FUYL",
    params: ["name", "visitorName", "date", "time", "reason"],
  }),
  "expert.cancelled.email": em({
    description: "Expert: consultation cancelled or moved to another expert",
    subject: "Off your schedule: {{visitorName}} on {{date}}",
    body: "Hi {{name}},\n\nThe Free Consultation with {{visitorName}} on {{date}} at {{time}} IST is no longer on your schedule. {{reason}}\n\nTeam FUYL",
  }),
  "expert.log_outcome.whatsapp": wa({
    description: "Expert: prompt to log the outcome after a call",
    providerName: "fuyl_expert_log_outcome",
    body: "Hi {{name}}, how did your call with {{visitorName}} go? Mark it as completed or no-show, and recommend FUYL if it suits them: {{portalLink}}\n\nTeam FUYL",
    params: ["name", "visitorName", "portalLink"],
  }),
  "expert.welcome.whatsapp": wa({
    description: "Expert: approved, with code and link",
    providerName: "fuyl_expert_welcome",
    body: "Welcome to FUYL Experts, {{name}}! Your application is approved.\n\nYour discount code: {{code}}\nYour share link: {{link}}\n\nSign in to your portal to get started: {{portalLink}}\n\nTeam FUYL",
    params: ["name", "code", "link", "portalLink"],
  }),
  "expert.welcome.email": em({
    description: "Expert: approved, with code and link",
    subject: "Welcome to FUYL Experts, {{name}}",
    body: "Hi {{name}},\n\nYou're approved. Your customers get {{discount}}% off FUYL Complete+ with your code {{code}}, or through your link {{link}}.\n\nYour commission plan: {{planName}}.\n\nSign in to your portal: {{portalLink}}\n\nTeam FUYL",
  }),
  "expert.changes_requested.whatsapp": wa({
    description: "Expert: FUYL asks for changes to the application",
    providerName: "fuyl_expert_changes",
    body: "Hi {{name}}, FUYL reviewed your expert profile and needs a change before approval.\n\nWhat to change: {{note}}\n\nUpdate your profile here: {{portalLink}}\n\nTeam FUYL",
    params: ["name", "note", "portalLink"],
  }),
  "expert.changes_requested.email": em({
    description: "Expert: FUYL asks for changes to the application",
    subject: "A change is needed on your FUYL expert profile",
    body: "Hi {{name}},\n\nWe reviewed your profile and need a change before approving it:\n\n{{note}}\n\nUpdate it here: {{portalLink}}\n\nTeam FUYL",
  }),
  "expert.status.email": em({
    description: "Expert: account paused, suspended, reactivated or application rejected",
    subject: "Your FUYL expert account: {{status}}",
    body: "Hi {{name}},\n\nYour FUYL expert account is now {{status}}.\n\n{{note}}\n\nQuestions? Reply to this email.\n\nTeam FUYL",
  }),
  "expert.plan_terms.email": em({
    description: "Expert: their commission plan's terms need accepting (new plan, or the terms changed)",
    subject: "Please accept your FUYL plan terms",
    body: "Hi {{name}},\n\nYour commission plan is {{plan}}, and its terms (version {{version}}) need your acceptance. Your earnings keep accruing, but payouts wait until you accept them.\n\nRead and accept: {{portalLink}}\n\nTeam FUYL",
  }),
  "expert.new_agreement.email": em({
    description: "Expert: a new agreement version needs accepting",
    subject: "Please accept the updated FUYL partner agreement",
    body: "Hi {{name}},\n\nFUYL has published version {{version}} of the partner agreement. Your earnings keep accruing, but payouts wait until you accept it.\n\nRead and accept: {{portalLink}}\n\nTeam FUYL",
  }),
  "expert.payout_paid.whatsapp": wa({
    description: "Expert: payout sent, with statement",
    providerName: "fuyl_expert_payout",
    body: "Hi {{name}}, FUYL has paid you ₹{{net}} for {{period}}.\n\nCommission: ₹{{gross}}\nTDS deducted: ₹{{tds}}\nBank reference: {{utr}}\n\nYour statement: {{statementLink}}\n\nTeam FUYL",
    params: ["name", "net", "period", "gross", "tds", "utr", "statementLink"],
  }),
  "expert.payout_paid.email": em({
    description: "Expert: payout sent, with statement",
    subject: "FUYL payout for {{period}}: ₹{{net}}",
    body: "Hi {{name}},\n\nWe've paid ₹{{net}} to {{payoutLabel}} for {{period}}.\n\nCommission: ₹{{gross}}\nTDS: ₹{{tds}}\nPaid: ₹{{net}}\nReference (UTR): {{utr}}\n\nYour statement: {{statementLink}}\n\nTeam FUYL",
  }),
  "expert.content_reviewed.email": em({
    description: "Expert: content approved, published or sent back",
    subject: "Your content \"{{title}}\": {{status}}",
    body: "Hi {{name}},\n\nYour content \"{{title}}\" is now {{status}}.\n\n{{comment}}\n\nSee it in your portal: {{portalLink}}\n\nTeam FUYL",
  }),

  /* ------------------------------- Customer -------------------------------- */
  "client.recommendation.whatsapp": wa({
    description: "Customer: an expert recommends FUYL (code applied)",
    providerName: "fuyl_recommendation",
    body: "Hi {{clientName}}, {{expertName}} recommends {{product}} for you.\n\nTheir note: {{note}}\n\nOrder with {{discount}}% off. Code {{code}} is already applied: {{link}}\n\nYour expert is a paid FUYL partner.",
    params: ["clientName", "expertName", "product", "note", "discount", "code", "link"],
  }),

  /* -------------------------------- Admin --------------------------------- */
  "admin.new_request.whatsapp": wa({
    description: "Admin: new consultation request",
    providerName: "fuyl_admin_new_request",
    body: "New free consultation request.\n\nVisitor: {{visitorName}}\nWhen: {{date}} at {{time}} IST\nGoals: {{goals}}\nLanguage: {{language}}\n\nPlease confirm by {{holdUntil}} in the queue: {{queueLink}}\n\nFUYL Experts",
    params: ["visitorName", "date", "time", "goals", "language", "holdUntil", "queueLink"],
  }),
  "admin.new_request.email": em({
    description: "Admin: new consultation request",
    subject: "New consultation request: {{visitorName}}, {{date}} {{time}}",
    body: "{{visitorName}} requested {{date}} at {{time}} IST.\nGoals: {{goals}}. Language: {{language}}.\nThe slot is held until {{holdUntil}}.\n\nOpen the queue: {{queueLink}}",
  }),
  "admin.confirmed.email": em({
    description: "Admin: consultation confirmed",
    subject: "Confirmed: {{visitorName}} with {{expertName}}, {{date}} {{time}}",
    body: "{{visitorName}} is confirmed with {{expertName}} on {{date}} at {{time}} IST.\n\n{{queueLink}}",
  }),
  "admin.low_rating.email": em({
    description: "Admin: a customer gave a low rating after a consultation",
    subject: "Low rating: {{rating}}/5 for {{expertName}}",
    body: "{{visitorName}} rated their consultation with {{expertName}} on {{date}} at {{rating}} out of 5.\n\n{{tags}}\n\nComment: {{comment}}\n\nCustomer: {{visitorName}}, {{visitorPhone}}\n\nSee all feedback: {{feedbackAdminLink}}",
  }),
  "admin.cancelled.email": em({
    description: "Admin: consultation cancelled",
    subject: "Cancelled: {{visitorName}}, {{date}} {{time}}",
    body: "The consultation for {{visitorName}} on {{date}} at {{time}} IST was cancelled. {{reason}}\n\n{{queueLink}}",
  }),
  "admin.hold_expired.whatsapp": wa({
    description: "Admin: hold time passed with no action; slot released",
    providerName: "fuyl_admin_hold_expired",
    body: "The hold time has passed for {{visitorName}}'s request on {{date}} at {{time}} IST, and the slot is released.\n\nPlease confirm, offer a new time or cancel it: {{queueLink}}\n\nFUYL Experts",
    params: ["visitorName", "date", "time", "queueLink"],
  }),
  "admin.hold_expired.email": em({
    description: "Admin: hold time passed with no action; slot released",
    subject: "Hold time passed: {{visitorName}}, {{date}} {{time}}",
    body: "Nobody acted on {{visitorName}}'s request for {{date}} at {{time}} IST within the hold time, so the slot is released.\n\nPlease confirm, offer a new time or cancel: {{queueLink}}",
  }),
  /* -------------------------------- Support ------------------------------- */
  "support.received.email": em({
    description: "Customer: we got your help request (acknowledgement)",
    subject: "We've got your message ({{ref}})",
    body: "Hi {{name}},\n\nThanks for writing to FUYL. We've got your message and will reply within {{replyWithin}}.\n\nYour reference: {{ref}}\nAbout: {{category}}{{bookingLine}}\n\nYour message:\n{{message}}\n\nTo add anything, just reply to this email.\n\nTeam FUYL",
  }),
  "support.reply.email": em({
    description: "Customer: FUYL's reply to their help request",
    subject: "Re: your message to FUYL ({{ref}})",
    body: "Hi {{name}},\n\n{{reply}}\n\nTo reply, just answer this email and quote {{ref}}.\n\nTeam FUYL",
  }),
  "support.whatsapp_reply.email": em({
    description: "Support inbox: someone replied to a FUYL WhatsApp message",
    subject: "WhatsApp reply from {{senderName}} ({{from}})",
    body: "{{senderName}} ({{from}}) replied on WhatsApp:\n\n{{text}}\n\nWhatsApp only lets FUYL write back freely within 24 hours of this message. Reply from WhatsApp Manager, or call them.\nAll replies: {{link}}",
  }),
  "support.new.email": em({
    description: "Support inbox: a new help request from a customer",
    subject: "{{urgentTag}}Help request {{ref}}: {{category}}",
    body: "{{name}} ({{email}}{{phoneLine}}) asked for help.\n\nAbout: {{category}}{{bookingLine}}\n\n{{message}}\n\nOpen in the admin panel: {{link}}\nReplying to this email goes straight to the customer.",
  }),
  "admin.support_urgent.whatsapp": wa({
    description: "Admin: urgent help request (joining problem around call time)",
    providerName: "fuyl_admin_support_urgent",
    body: "Urgent help request {{ref}}: {{category}}\n\nCustomer: {{name}}, {{phone}}\nConsultation: {{booking}}\n\nOpen it in the admin panel: {{link}}\n\nFUYL Experts",
    params: ["ref", "category", "name", "phone", "booking", "link"],
  }),
  "admin.application.email": em({
    description: "Admin: an expert sent their profile for review",
    subject: "New expert application: {{name}} ({{profession}})",
    body: "{{name}} ({{profession}}, {{city}}) sent their profile for review.\n\nReview: {{link}}",
  }),
};

export const DEFAULT_TEMPLATES: MessageTemplate[] = Object.entries(DEFS).map(([id, d]) => ({
  id,
  ...d,
  params: d.channel === "whatsapp" ? (d.params ?? variablesOf(d.body)) : variablesOf(`${d.subject ?? ""} ${d.body}`),
}));

export const defaultTemplate = (id: string) => DEFAULT_TEMPLATES.find((t) => t.id === id);
