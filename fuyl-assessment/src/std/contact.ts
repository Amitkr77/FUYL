import { z } from "zod";
import { AnswersSchema } from "./flow";

/**
 * WhatsApp number → E.164. A bare 10-digit Indian mobile (optionally with a
 * leading 0 or 91) gets +91; other countries need their + code. Null if invalid.
 */
export function normalisePhone(raw: string): string | null {
  const s = raw.trim().replace(/[\s()-]/g, "");
  if (/^\+\d{8,15}$/.test(s)) {
    if (s.startsWith("+91") && !/^\+91[6-9]\d{9}$/.test(s)) return null;
    return s;
  }
  const digits = s.replace(/^0+/, "");
  if (/^[6-9]\d{9}$/.test(digits)) return `+91${digits}`;
  if (/^91[6-9]\d{9}$/.test(digits)) return `+${digits}`;
  return null;
}

/** "+919812345678" → "+91 98•••••678" (admin lists and logs). */
export const maskPhone = (p: string) => (p.length > 7 ? `${p.slice(0, 3)} ${p.slice(3, 5)}•••••${p.slice(-3)}` : p);

const utmField = z.string().trim().max(120).optional();

export const SubmitSchema = z.object({
  answers: AnswersSchema,
  contact: z.object({
    name: z.string().trim().min(1, "Please enter your name.").max(80),
    phone: z.string().trim().min(6, "Please enter your WhatsApp number.").max(24),
    email: z.string().trim().toLowerCase().email("Please enter a valid email address.").max(200),
  }),
  consent: z.object({
    report: z.literal(true, { errorMap: () => ({ message: "Please tick the box so we can create and send your report." }) }),
    marketing: z.boolean(),
  }),
  utm: z.object({ source: utmField, medium: utmField, campaign: utmField, content: utmField, term: utmField }).partial().optional(),
  company: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{2,24}$/)
    .optional(),
  /** Anonymous funnel id from the browser. */
  sid: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/).optional(),
  hp: z.string().max(200).optional(),
  human: z.string().max(2048).optional(),
});
export type SubmitBody = z.infer<typeof SubmitSchema>;
