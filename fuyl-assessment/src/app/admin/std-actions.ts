"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AdminAuthError, audit, requireAdmin, type AdminRole } from "@/lib/admin/auth";
import { randomToken, sha256 } from "@/lib/crypto";
import { connectDB } from "@/lib/db";
import { env } from "@/lib/env";
import { Company, StdReport } from "@/models/std";
import { completeDeletion } from "@/std/admin";
import { reportUrl } from "@/std/links";

/** Standard assessment admin actions (contacts, deletions, companies). Admins only; every action is audit-logged. */
type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function guarded<T extends object>(roles: AdminRole[], fn: (actor: { email: string }) => Promise<Result<T>>): Promise<Result<T>> {
  try {
    return await fn(await requireAdmin(roles));
  } catch (err) {
    if (err instanceof AdminAuthError) return { ok: false, error: err.message };
    console.error("[std admin action]", err);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

const Id = z.string().regex(/^[a-f0-9]{24}$/);
const Code = z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{2,24}$/, "Use 2–24 letters, numbers, - or _.");

export async function completeDeletionAction(contactId: string) {
  return guarded(["admin"], async (actor) => {
    const id = Id.parse(contactId);
    if (!(await completeDeletion(id))) return { ok: false, error: "Contact not found." };
    await audit(actor.email, "std.deletion.complete", id);
    revalidatePath("/admin/standard/contacts");
    return { ok: true };
  });
}

/** Issues a fresh link to a contact's latest report (old links keep working). */
export async function reportLinkAction(reportId: string) {
  return guarded<{ url: string }>(["admin"], async (actor) => {
    const id = Id.parse(reportId);
    await connectDB();
    const token = randomToken(32);
    const r = await StdReport.updateOne({ _id: id }, { $push: { tokenHashes: sha256(token) } });
    if (!r.matchedCount) return { ok: false, error: "Report not found." };
    await audit(actor.email, "std.report.link", id);
    return { ok: true, url: reportUrl(env().APP_URL, token) };
  });
}

export async function saveCompanyAction(input: { code: string; name: string; contactEmail?: string }) {
  return guarded(["admin"], async (actor) => {
    const parsed = z
      .object({ code: Code, name: z.string().trim().min(1, "Enter the company name.").max(80), contactEmail: z.string().trim().email().max(200).optional().or(z.literal("")) })
      .safeParse(input);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
    await connectDB();
    const { code, name, contactEmail } = parsed.data;
    await Company.updateOne({ code }, { $set: { name, ...(contactEmail ? { contactEmail } : {}) }, $setOnInsert: { code, hrEnabled: true } }, { upsert: true });
    await audit(actor.email, "std.company.save", code);
    revalidatePath("/admin/standard/companies");
    return { ok: true };
  });
}

/** Creates (or replaces) the company's private HR link. The link is shown once; the old one stops working. */
export async function hrLinkAction(code: string) {
  return guarded<{ url: string }>(["admin"], async (actor) => {
    const c = Code.parse(code);
    await connectDB();
    const token = randomToken(32);
    const r = await Company.updateOne({ code: c }, { $set: { hrTokenHash: sha256(token), hrEnabled: true } });
    if (!r.matchedCount) return { ok: false, error: "Register the company first." };
    await audit(actor.email, "std.company.hr_link", c);
    revalidatePath("/admin/standard/companies");
    return { ok: true, url: `${env().APP_URL.replace(/\/$/, "")}/hr/${token}` };
  });
}

export async function toggleHrAction(code: string, enabled: boolean) {
  return guarded(["admin"], async (actor) => {
    const c = Code.parse(code);
    await connectDB();
    await Company.updateOne({ code: c }, { $set: { hrEnabled: enabled } });
    await audit(actor.email, enabled ? "std.company.hr_on" : "std.company.hr_off", c);
    revalidatePath("/admin/standard/companies");
    return { ok: true };
  });
}

/** Read Gmail's bounce notices now instead of waiting for the daily run. */
export async function checkBouncesAction() {
  return guarded<{ found: number; marked: number }>(["admin"], async (actor) => {
    const { checkBounces } = await import("@/std/bounces");
    const run = await checkBounces();
    if ("skipped" in run) return { ok: false, error: "Bounce checks need Gmail SMTP (SMTP_HOST=smtp.gmail.com with SMTP_USER and SMTP_PASS)." };
    await audit(actor.email, "std.bounces.check", undefined, { found: run.found, marked: run.marked, unmatched: run.unmatched });
    revalidatePath("/admin/standard");
    return { ok: true, found: run.found, marked: run.marked };
  });
}
