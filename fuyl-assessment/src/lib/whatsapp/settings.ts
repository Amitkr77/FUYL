import "server-only";
import { z } from "zod";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { connectDB } from "@/lib/db";
import { env } from "@/lib/env";
import { AppSetting } from "@/models/admin";

/**
 * WhatsApp report delivery through Meta's WhatsApp Cloud API, set up in
 * /admin → WhatsApp. It uses the same Meta app, number and token as the
 * expert portal (fuyl-expert-portal), whose webhook forwards the updates for
 * our messages here. The access token and app secret are stored encrypted
 * (see encryptSecret) and never sent back to the browser.
 */

const digits = (label: string) =>
  z
    .string()
    .trim()
    .regex(/^\d{0,30}$/, `${label} is a number (digits only), as Meta shows it.`);

/** The fields an admin edits. Secrets are separate: blank means "keep the saved one". */
export const WhatsAppFormSchema = z.object({
  enabled: z.boolean(),
  businessPhone: z.string().trim().max(24),
  phoneNumberId: digits("Phone number ID"),
  wabaId: digits("WhatsApp Business Account ID"),
  appId: digits("App ID"),
  apiVersion: z
    .string()
    .trim()
    .regex(/^v\d{2}\.0$/, "Use the form v26.0."),
  templateName: z
    .string()
    .trim()
    .regex(/^[a-z0-9_]{1,512}$/, "Lower-case letters, numbers and underscores only."),
  templateLanguage: z
    .string()
    .trim()
    .regex(/^[a-z]{2,3}(_[A-Z]{2})?$/, "A Meta language code, such as en or en_US."),
  accessToken: z.string().trim().max(1000).optional(),
  appSecret: z.string().trim().max(200).optional(),
});
export type WhatsAppForm = z.infer<typeof WhatsAppFormSchema>;

export interface TemplateState {
  id?: string;
  status: string; // Meta's status: PENDING, APPROVED, REJECTED, PAUSED, DISABLED…
  category?: string;
  rejectedReason?: string;
  /** The URL the template's button opens, without the per-report token. */
  buttonBase?: string;
  syncedAt: string;
}

export interface PhoneState {
  display?: string;
  verifiedName?: string;
  quality?: string;
  nameStatus?: string;
  status?: string;
  checkedAt: string;
}

interface Stored extends Omit<WhatsAppForm, "accessToken" | "appSecret"> {
  accessToken?: string; // encrypted
  appSecret?: string; // encrypted
  template?: TemplateState;
  phone?: PhoneState;
}

/** Everything the server needs to call Meta (secrets decrypted). */
export interface WhatsAppConfig extends Omit<Stored, "accessToken" | "appSecret"> {
  accessToken?: string;
  appSecret?: string;
  /** A secret was saved but can't be read (SESSION_SECRET changed): it must be entered again. */
  unreadable: ("accessToken" | "appSecret")[];
}

/** What the admin page shows: no secrets, only whether they're saved. */
export interface WhatsAppView extends Omit<Stored, "accessToken" | "appSecret"> {
  hasAccessToken: boolean;
  accessTokenHint?: string;
  hasAppSecret: boolean;
  unreadable: ("accessToken" | "appSecret")[];
}

const KEY = "whatsapp";
const TTL_MS = 15_000;
const g = globalThis as unknown as { __fuylWa?: { at: number; value: WhatsAppConfig } | null };

export const GRAPH_DEFAULT_VERSION = "v26.0";
export const DEFAULT_TEMPLATE = "fuyl_wellness_report";

const defaults = (): Stored => ({
  enabled: false,
  businessPhone: "+91 92747 87827",
  phoneNumberId: "",
  wabaId: "",
  appId: "",
  apiVersion: GRAPH_DEFAULT_VERSION,
  templateName: DEFAULT_TEMPLATE,
  templateLanguage: "en",
});

async function readStored(): Promise<Stored> {
  await connectDB();
  const doc = await AppSetting.findById(KEY).lean();
  // Older saves may hold a webhook verify token; the webhook now belongs to the expert portal.
  const value = { ...((doc?.value ?? {}) as Partial<Stored> & { verifyToken?: string }) };
  delete value.verifyToken;
  return { ...defaults(), ...value };
}

/** Settings with secrets decrypted, cached for a few seconds. */
export async function getWhatsAppConfig(): Promise<WhatsAppConfig> {
  const c = g.__fuylWa;
  if (c && Date.now() - c.at < TTL_MS) return c.value;
  const stored = await readStored();
  const secret = env().SESSION_SECRET;
  const unreadable: WhatsAppConfig["unreadable"] = [];
  const open = (field: "accessToken" | "appSecret") => {
    const v = stored[field];
    if (!v) return undefined;
    const plain = decryptSecret(v, secret);
    if (plain === null) unreadable.push(field);
    return plain ?? undefined;
  };
  const value: WhatsAppConfig = { ...stored, accessToken: open("accessToken"), appSecret: open("appSecret"), unreadable };
  g.__fuylWa = { at: Date.now(), value };
  return value;
}

export async function getWhatsAppView(): Promise<WhatsAppView> {
  const { accessToken, appSecret, ...rest } = await getWhatsAppConfig();
  return {
    ...rest,
    hasAccessToken: Boolean(accessToken),
    ...(accessToken ? { accessTokenHint: `••••${accessToken.slice(-4)}` } : {}),
    hasAppSecret: Boolean(appSecret),
  };
}

/** Save the admin's form. Blank secret fields keep the saved values. */
export async function saveWhatsAppForm(form: WhatsAppForm, by: string) {
  const { accessToken, appSecret, ...fields } = form;
  const secret = env().SESSION_SECRET;
  const set: Record<string, unknown> = Object.fromEntries(Object.entries(fields).map(([k, v]) => [`value.${k}`, v]));
  if (accessToken) set["value.accessToken"] = encryptSecret(accessToken, secret);
  if (appSecret) set["value.appSecret"] = encryptSecret(appSecret, secret);
  await connectDB();
  await AppSetting.updateOne({ _id: KEY }, { $set: { ...set, updatedBy: by } }, { upsert: true });
  g.__fuylWa = null;
}

/** Record what Meta reported about the template or the number. */
export async function saveWhatsAppState(state: { template?: TemplateState; phone?: PhoneState }) {
  const set: Record<string, unknown> = {};
  if (state.template) set["value.template"] = state.template;
  if (state.phone) set["value.phone"] = state.phone;
  if (!Object.keys(set).length) return;
  await connectDB();
  await AppSetting.updateOne({ _id: KEY }, { $set: set }, { upsert: true });
  g.__fuylWa = null;
}

/** Which required details are still missing for sending (empty when ready). */
export function missingForSending(c: Pick<WhatsAppConfig, "phoneNumberId" | "accessToken" | "templateName" | "templateLanguage">): string[] {
  const out: string[] = [];
  if (!c.phoneNumberId) out.push("Phone number ID");
  if (!c.accessToken) out.push("Access token");
  if (!c.templateName) out.push("Template name");
  if (!c.templateLanguage) out.push("Template language");
  return out;
}
