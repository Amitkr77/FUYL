"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/lib/admin/auth";
import { guarded, type ActionResult } from "@/lib/admin/guarded";
import { env } from "@/lib/env";
import {
  MetaError,
  buttonBase,
  createTemplate,
  findTemplate,
  getPhone,
  sendMessage,
  templateDefinition,
  templateMessage,
  uploadExampleHandle,
  uploadMedia,
  type GraphAuth,
} from "@/lib/whatsapp/meta";
import { SAMPLE_PDF_NAME, renderSamplePdf } from "@/lib/whatsapp/samplePdf";
import { WhatsAppFormSchema, getWhatsAppConfig, saveWhatsAppForm, saveWhatsAppState, type WhatsAppConfig } from "@/lib/whatsapp/settings";
import { normalisePhone } from "@/std/contact";

const PATH = "/admin/whatsapp";

/** Meta's own wording is the most useful thing to show the admin. */
const metaFail = (e: unknown, what: string): ActionResult => {
  if (e instanceof MetaError) return { ok: false, error: `${what}: ${e.message}${e.code ? ` (Meta code ${e.code})` : ""}` };
  throw e;
};

/** The saved settings, or a message naming what's still missing. */
async function ready(need: ("phoneNumberId" | "wabaId" | "appId")[]): Promise<{ c: WhatsAppConfig; auth: GraphAuth } | { error: string }> {
  const c = await getWhatsAppConfig();
  if (c.unreadable.includes("accessToken")) return { error: "The saved access token can't be read (SESSION_SECRET changed). Paste it again and save." };
  const labels = { phoneNumberId: "Phone number ID", wabaId: "WhatsApp Business Account ID", appId: "App ID" };
  const missing = [...(c.accessToken ? [] : ["Access token"]), ...need.filter((k) => !c[k]).map((k) => labels[k])];
  if (missing.length) return { error: `Save these first: ${missing.join(", ")}.` };
  return { c, auth: { apiVersion: c.apiVersion, accessToken: c.accessToken! } };
}

export async function saveWhatsAppSettingsAction(input: unknown): Promise<ActionResult> {
  return guarded(["admin"], async (actor): Promise<ActionResult> => {
    const parsed = WhatsAppFormSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Please fix the highlighted fields.", issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) };
    }
    const { accessToken, appSecret, ...rest } = parsed.data;
    await saveWhatsAppForm(parsed.data, actor.email);
    // Never put secrets in the audit log; only whether they changed.
    await audit(actor.email, "whatsapp.settings", "whatsapp", { ...rest, accessTokenChanged: Boolean(accessToken), appSecretChanged: Boolean(appSecret) });
    revalidatePath(PATH);
    return { ok: true };
  });
}

/** Read the number's details from Meta (confirms the IDs and token work). */
export async function checkWhatsAppConnectionAction(): Promise<ActionResult<{ message: string }>> {
  return guarded(["admin"], async (actor): Promise<ActionResult<{ message: string }>> => {
    const r = await ready(["phoneNumberId"]);
    if ("error" in r) return { ok: false, error: r.error };
    try {
      const p = await getPhone(r.auth, r.c.phoneNumberId);
      await saveWhatsAppState({
        phone: {
          display: p.display_phone_number,
          verifiedName: p.verified_name,
          quality: p.quality_rating,
          nameStatus: p.name_status,
          status: p.status,
          checkedAt: new Date().toISOString(),
        },
      });
      await audit(actor.email, "whatsapp.check", "whatsapp");
      revalidatePath(PATH);
      return { ok: true, message: `Connected: ${p.verified_name ?? "your business"} · ${p.display_phone_number ?? r.c.phoneNumberId}.` };
    } catch (e) {
      return metaFail(e, "Connection check failed") as ActionResult<{ message: string }>;
    }
  });
}

/** Submit the report template to Meta for review (with a sample PDF as the header example). */
export async function createWhatsAppTemplateAction(): Promise<ActionResult<{ status: string }>> {
  return guarded(["admin"], async (actor): Promise<ActionResult<{ status: string }>> => {
    const r = await ready(["wabaId", "appId"]);
    if ("error" in r) return { ok: false, error: r.error };
    const { c, auth } = r;
    const { APP_URL } = env();
    try {
      const existing = await findTemplate(auth, c.wabaId, c.templateName, c.templateLanguage);
      if (existing) {
        await saveWhatsAppState({
          template: { id: existing.id, status: existing.status, category: existing.category, rejectedReason: existing.rejected_reason || undefined, buttonBase: c.template?.buttonBase, syncedAt: new Date().toISOString() },
        });
        revalidatePath(PATH);
        return { ok: false, error: `A template named "${c.templateName}" (${c.templateLanguage}) already exists on Meta (${existing.status}). Use "Sync status", or change the template name to create a new one.` };
      }
      const handle = await uploadExampleHandle(auth, c.appId, await renderSamplePdf(), SAMPLE_PDF_NAME);
      const created = await createTemplate(auth, c.wabaId, templateDefinition({ name: c.templateName, language: c.templateLanguage, appUrl: APP_URL, headerHandle: handle }));
      await saveWhatsAppState({
        template: { id: created.id, status: created.status, category: created.category, buttonBase: buttonBase(APP_URL), syncedAt: new Date().toISOString() },
      });
      await audit(actor.email, "whatsapp.template.create", c.templateName, { status: created.status });
      revalidatePath(PATH);
      return { ok: true, status: created.status };
    } catch (e) {
      return metaFail(e, "Template not created") as ActionResult<{ status: string }>;
    }
  });
}

/** Fetch the template's review status from Meta. */
export async function syncWhatsAppTemplateAction(): Promise<ActionResult<{ status: string }>> {
  return guarded(["admin"], async (): Promise<ActionResult<{ status: string }>> => {
    const r = await ready(["wabaId"]);
    if ("error" in r) return { ok: false, error: r.error };
    const { c, auth } = r;
    try {
      const t = await findTemplate(auth, c.wabaId, c.templateName, c.templateLanguage);
      const syncedAt = new Date().toISOString();
      if (!t) {
        await saveWhatsAppState({ template: { status: "NOT_FOUND", syncedAt } });
        revalidatePath(PATH);
        return { ok: true, status: "NOT_FOUND" };
      }
      await saveWhatsAppState({
        template: { id: t.id, status: t.status, category: t.category, rejectedReason: t.rejected_reason && t.rejected_reason !== "NONE" ? t.rejected_reason : undefined, buttonBase: c.template?.buttonBase, syncedAt },
      });
      revalidatePath(PATH);
      return { ok: true, status: t.status };
    } catch (e) {
      return metaFail(e, "Sync failed") as ActionResult<{ status: string }>;
    }
  });
}

/** Send the approved template to one number, with the sample PDF. */
export async function sendWhatsAppTestAction(rawTo: string): Promise<ActionResult> {
  return guarded(["admin"], async (actor): Promise<ActionResult> => {
    const to = normalisePhone(String(rawTo ?? ""));
    if (!to) return { ok: false, error: "Enter a valid WhatsApp number, e.g. 98765 43210 or +44 7700 900123." };
    const r = await ready(["phoneNumberId"]);
    if ("error" in r) return { ok: false, error: r.error };
    const { c, auth } = r;
    try {
      const mediaId = await uploadMedia(auth, c.phoneNumberId, await renderSamplePdf(), SAMPLE_PDF_NAME);
      await sendMessage(
        auth,
        c.phoneNumberId,
        templateMessage({ to, template: c.templateName, language: c.templateLanguage, name: "Test", score: 72, token: "sample-report-link", mediaId, filename: SAMPLE_PDF_NAME }),
      );
      await audit(actor.email, "whatsapp.test", `${to.slice(0, 5)}•••••`);
      return { ok: true };
    } catch (e) {
      return metaFail(e, "Test message not sent");
    }
  });
}
