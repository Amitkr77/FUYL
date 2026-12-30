"use server";

import { revalidatePath } from "next/cache";
import { cleanParam, cleanPhone, MAX_RECIPIENTS } from "@/lib/broadcast";
import type { ActionResult } from "./actions";
import { adminFor } from "./admin-session";
import { audit } from "./audit";
import { bulkTemplates, cancelBroadcast, createBroadcast, sendBatch, sendTemplate } from "./broadcasts";
import { requestMeta } from "./rate-limit";

const fail = (error: string): ActionResult => ({ ok: false, error });

/** The approved template by name, as Meta has it now (never trust the browser's copy). */
async function approved(name: string, language: string) {
  const { templates, error } = await bulkTemplates();
  if (error) return { error };
  const t = templates.find((x) => x.name === name && x.language === language);
  return t ? { template: t } : { error: "That template isn't approved on WhatsApp any more. Reload and pick another." };
}

export async function sendBulkTest(input: { templateName: string; language: string; phone: string; vars: string[] }): Promise<ActionResult> {
  const a = await adminFor("super_admin");
  if ("error" in a) return fail(a.error);
  const phone = cleanPhone(input.phone);
  if (!phone) return fail("Enter a valid mobile number for the test.");
  const t = await approved(input.templateName, input.language);
  if ("error" in t) return fail(t.error ?? "Template not found");
  const vars = input.vars.slice(0, t.template.params).map(cleanParam);
  if (vars.length < t.template.params || vars.some((v) => !v)) return fail("Fill in every blank of the template first.");
  const r = await sendTemplate(phone, t.template, vars);
  if (r.status === "failed") return fail(`WhatsApp refused the test: ${r.error}`);
  return { ok: true, message: r.status === "logged" ? "Test logged (WhatsApp is off on this copy)" : `Test sent to ${phone}` };
}

/** Each blank is either a column of the list (the row's value) or the same text for everyone. */
type ParamSource = { kind: "column" } | { kind: "text"; text: string };

export async function createBulkSend(input: {
  name: string;
  templateName: string;
  language: string;
  params: ParamSource[];
  rows: { phone: string; name?: string; values: string[] }[];
  leftOut?: { invalid: number; duplicate: number };
}): Promise<ActionResult> {
  const a = await adminFor("super_admin");
  if ("error" in a) return fail(a.error);
  if (!input.rows.length) return fail("The list is empty.");
  if (input.rows.length > MAX_RECIPIENTS * 1.5) return fail(`Up to ${MAX_RECIPIENTS.toLocaleString("en-IN")} people per send. Split the list.`);
  const t = await approved(input.templateName, input.language);
  if ("error" in t) return fail(t.error ?? "Template not found");
  const rows = input.rows.map((r) => ({
    phone: r.phone,
    name: r.name,
    vars: Array.from({ length: t.template.params }, (_, i) => {
      const p = input.params[i];
      return p?.kind === "text" ? p.text : (r.values[i] ?? "");
    }),
  }));
  const r = await createBroadcast({ name: input.name.trim() || t.template.name, template: t.template, rows, admin: { id: a.id, name: a.name }, leftOut: input.leftOut });
  if (!r.total) return fail("Nobody left to send to: every number was invalid, repeated or had replied STOP.");
  const { ip } = await requestMeta();
  await audit({ actor: a.id, action: "bulk_whatsapp.created", object: r.id, after: { template: t.template.name, total: r.total, skipped: r.skipped }, ip });
  revalidatePath("/admin/broadcasts");
  return { ok: true, id: r.id, message: `Sending to ${r.total.toLocaleString("en-IN")} people` };
}

/** The screen calls this in a loop while it's open; the scheduled job carries on otherwise. */
export async function sendBulkBatch(id: string): Promise<{ ok: true; remaining: number; sent: number; failed: number } | { ok: false; error: string }> {
  const a = await adminFor("super_admin");
  if ("error" in a) return { ok: false, error: a.error };
  const r = await sendBatch(id);
  return { ok: true, ...r };
}

export async function cancelBulkSend(id: string): Promise<ActionResult> {
  const a = await adminFor("super_admin");
  if ("error" in a) return fail(a.error);
  const n = await cancelBroadcast(id);
  const { ip } = await requestMeta();
  await audit({ actor: a.id, action: "bulk_whatsapp.cancelled", object: id, after: { notSent: n }, ip });
  revalidatePath(`/admin/broadcasts/${id}`);
  return { ok: true, message: `Stopped. ${n.toLocaleString("en-IN")} people weren't sent to.` };
}
