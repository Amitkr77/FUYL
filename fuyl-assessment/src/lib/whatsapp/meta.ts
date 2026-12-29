import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Meta WhatsApp Cloud API (graph.facebook.com). The pure builders below make
 * the template definition and the per-report message; the rest are thin calls.
 */

const GRAPH = "https://graph.facebook.com";

export interface GraphAuth {
  apiVersion: string;
  accessToken: string;
}

export class MetaError extends Error {
  constructor(
    message: string,
    readonly code?: number,
  ) {
    super(message);
  }
}

// ─── The report template ───────────────────────────────────────────────────

/** The message text. {{1}} = first name, {{2}} = Wellness Score. The PDF goes in the header. */
export const TEMPLATE_BODY =
  "Hi {{1}}, your FUYL Wellness Report is ready.\n\nWellness Score: {{2}} out of 100.\n\nYour full report is attached as a PDF. Tap the button below to view it online.";
export const TEMPLATE_FOOTER = "FUYL Wellness Assessment";
export const TEMPLATE_BUTTON = "View my report";

/** The button opens the report page; Meta adds the per-report token at the end. */
export const buttonBase = (appUrl: string) => `${appUrl.replace(/\/$/, "")}/report/`;

/** The definition sent to Meta to create the template (Utility category: a report the person asked for). */
export function templateDefinition(o: { name: string; language: string; appUrl: string; headerHandle: string }) {
  const base = buttonBase(o.appUrl);
  return {
    name: o.name,
    language: o.language,
    category: "UTILITY",
    components: [
      { type: "HEADER", format: "DOCUMENT", example: { header_handle: [o.headerHandle] } },
      { type: "BODY", text: TEMPLATE_BODY, example: { body_text: [["Priya", "72"]] } },
      { type: "FOOTER", text: TEMPLATE_FOOTER },
      { type: "BUTTONS", buttons: [{ type: "URL", text: TEMPLATE_BUTTON, url: `${base}{{1}}`, example: [`${base}sample-report-link`] }] },
    ],
  };
}

/** Meta rejects body values with new lines, tabs or more than four spaces in a row. */
export const cleanParam = (v: string, fallback: string, max = 60) => v.replace(/\s+/g, " ").trim().slice(0, max) || fallback;

/** "+91 98765 43210" → "919876543210" (Meta's format). */
export const waNumber = (e164: string) => e164.replace(/\D/g, "");

/** The per-report template message: PDF (uploaded media id) in the header, name and score in the body, token on the button. */
export function templateMessage(o: { to: string; template: string; language: string; name: string; score: number; token: string; mediaId: string; filename: string }) {
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: waNumber(o.to),
    type: "template",
    template: {
      name: o.template,
      language: { code: o.language },
      components: [
        { type: "header", parameters: [{ type: "document", document: { id: o.mediaId, filename: o.filename } }] },
        {
          type: "body",
          parameters: [
            { type: "text", text: cleanParam(o.name, "there") },
            { type: "text", text: String(Math.round(o.score)) },
          ],
        },
        { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: o.token }] },
      ],
    },
  };
}

// ─── Webhook signature ─────────────────────────────────────────────────────

/** Meta signs each webhook with the app secret: X-Hub-Signature-256: sha256=<hex HMAC of the raw body>. */
export function validSignature(rawBody: string, header: string | null, appSecret: string): boolean {
  if (!header?.startsWith("sha256=")) return false;
  const expected = Buffer.from(createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex"), "utf8");
  const got = Buffer.from(header.slice(7), "utf8");
  return got.length === expected.length && timingSafeEqual(got, expected);
}

// ─── Calls ─────────────────────────────────────────────────────────────────

async function graph<T>(auth: GraphAuth, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${GRAPH}/${auth.apiVersion}/${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${auth.accessToken}`, ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(20_000),
  });
  const body = (await res.json().catch(() => ({}))) as { error?: { message?: string; error_user_msg?: string; error_user_title?: string; code?: number } } & T;
  if (!res.ok || body.error) {
    const e = body.error;
    throw new MetaError(e?.error_user_msg || e?.message || `Meta returned HTTP ${res.status}`, e?.code);
  }
  return body;
}

const json = (body: unknown): RequestInit => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** Upload a file for sending; returns the media id (valid for 30 days). */
export async function uploadMedia(auth: GraphAuth, phoneNumberId: string, file: Buffer, filename: string, type = "application/pdf"): Promise<string> {
  const form = new FormData();
  form.append("messaging_product", "whatsapp");
  form.append("type", type);
  form.append("file", new Blob([new Uint8Array(file)], { type }), filename);
  const r = await graph<{ id: string }>(auth, `${phoneNumberId}/media`, { method: "POST", body: form });
  return r.id;
}

export async function sendMessage(auth: GraphAuth, phoneNumberId: string, message: unknown): Promise<string | undefined> {
  const r = await graph<{ messages?: { id: string }[] }>(auth, `${phoneNumberId}/messages`, json(message));
  return r.messages?.[0]?.id;
}

/**
 * A sample file for the template's header example. Meta wants it through the
 * Resumable Upload API, which belongs to the app (hence the App ID).
 */
export async function uploadExampleHandle(auth: GraphAuth, appId: string, file: Buffer, filename: string): Promise<string> {
  const q = new URLSearchParams({ file_name: filename, file_length: String(file.length), file_type: "application/pdf" });
  const session = await graph<{ id: string }>(auth, `${appId}/uploads?${q}`, { method: "POST" });
  const res = await fetch(`${GRAPH}/${auth.apiVersion}/${session.id}`, {
    method: "POST",
    headers: { Authorization: `OAuth ${auth.accessToken}`, file_offset: "0" },
    body: new Uint8Array(file),
    signal: AbortSignal.timeout(30_000),
  });
  const body = (await res.json().catch(() => ({}))) as { h?: string; error?: { message?: string } };
  if (!res.ok || !body.h) throw new MetaError(body.error?.message || `Sample upload failed (HTTP ${res.status})`);
  return body.h;
}

export async function createTemplate(auth: GraphAuth, wabaId: string, definition: unknown): Promise<{ id: string; status: string; category?: string }> {
  return graph(auth, `${wabaId}/message_templates`, json(definition));
}

export interface MetaTemplate {
  id: string;
  name: string;
  language: string;
  status: string;
  category?: string;
  rejected_reason?: string;
}

/** The template with this name and language, or null if it doesn't exist on the account. */
export async function findTemplate(auth: GraphAuth, wabaId: string, name: string, language: string): Promise<MetaTemplate | null> {
  const q = new URLSearchParams({ name, fields: "id,name,language,status,category,rejected_reason", limit: "50" });
  const r = await graph<{ data?: MetaTemplate[] }>(auth, `${wabaId}/message_templates?${q}`);
  return r.data?.find((t) => t.name === name && t.language === language) ?? null;
}

export interface MetaPhone {
  display_phone_number?: string;
  verified_name?: string;
  quality_rating?: string;
  name_status?: string;
  status?: string;
}

export async function getPhone(auth: GraphAuth, phoneNumberId: string): Promise<MetaPhone> {
  return graph(auth, `${phoneNumberId}?fields=display_phone_number,verified_name,quality_rating,name_status,status`);
}
