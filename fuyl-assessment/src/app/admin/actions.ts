"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { AdminAuthError, audit, login, loginWithOtp, logout, requireAdmin, type AdminRole } from "@/lib/admin/auth";
import { requestOtp } from "@/lib/admin/otp";
import { normaliseCode } from "@/lib/admin/otpCode";
import { connectDB } from "@/lib/db";
import { clientIpFromHeaders, isRateLimited, rateLimit } from "@/lib/rateLimit";
import { AdminUser } from "@/models/admin";

export type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string; issues?: { path: string; message: string }[] };

/** Run an admin action with a role check; auth failures become a safe message. */
async function guarded<T extends object>(roles: AdminRole[], fn: (actor: { email: string; id: string }) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    const admin = await requireAdmin(roles);
    return await fn(admin);
  } catch (err) {
    if (err instanceof AdminAuthError) return { ok: false, error: err.message };
    console.error("[admin action]", err);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}


// ─── Auth ───────────────────────────────────────────────────────────────────

export async function loginAction(_prev: { error?: string } | undefined, form: FormData): Promise<{ error?: string }> {
  // Only FAILED attempts count toward the per-IP limit, so a team sharing one
  // office IP isn't locked out by normal sign-ins. Each account also locks
  // itself for 15 minutes after 5 failures (see login()).
  const ip = await clientIpFromHeaders();
  const key = `admin-login-fail:${ip}`;
  if (isRateLimited(key, 10)) return { error: "Too many failed attempts. Please wait a few minutes." };
  const email = String(form.get("email") ?? "");
  const password = String(form.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password." };
  const r = await login(email, password);
  if (!r.ok) {
    rateLimit(key, 10, 10 * 60_000);
    return { error: r.error };
  }
  redirect("/admin");
}

/** Step 1 of code sign-in: email a one-time code (same answer for unknown emails). */
export async function requestOtpAction(emailInput: string): Promise<{ ok: true } | { ok: false; error: string; retryAfter?: number }> {
  const ip = await clientIpFromHeaders();
  if (!rateLimit(`admin-otp-request:${ip}`, 10, 10 * 60_000).ok) return { ok: false, error: "Too many requests. Please wait a few minutes." };
  const email = z.string().trim().toLowerCase().email().safeParse(emailInput);
  if (!email.success) return { ok: false, error: "Please enter a valid email address." };
  try {
    return await requestOtp(email.data);
  } catch (err) {
    console.error("[otp] request failed", err);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

/** Step 2 of code sign-in: check the code and start the session. */
export async function verifyOtpAction(emailInput: string, codeInput: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const ip = await clientIpFromHeaders();
  const key = `admin-login-fail:${ip}`;
  if (isRateLimited(key, 10)) return { ok: false, error: "Too many failed attempts. Please wait a few minutes." };
  const code = normaliseCode(String(codeInput ?? ""));
  if (!code) return { ok: false, error: "Enter the 6-digit code from the email." };
  const r = await loginWithOtp(String(emailInput ?? ""), code);
  if (!r.ok) {
    rateLimit(key, 10, 10 * 60_000);
    return r;
  }
  return { ok: true };
}

export async function logoutAction(): Promise<void> {
  await logout();
  redirect("/admin/login");
}

// ─── Users ──────────────────────────────────────────────────────────────────

/** New users sign in with emailed one-time codes — no password is created or shared. */
export async function createUserAction(input: { email: string; name: string; role: AdminRole }) {
  return guarded<object>(["admin"], async (actor) => {
    const parsed = z
      .object({ email: z.string().trim().toLowerCase().email(), name: z.string().trim().min(1).max(80), role: z.enum(["admin", "reviewer"]) })
      .safeParse(input);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
    await connectDB();
    if (await AdminUser.exists({ email: parsed.data.email })) return { ok: false, error: "A user with that email already exists." };
    await AdminUser.create(parsed.data);
    await audit(actor.email, "user.create", parsed.data.email, { role: parsed.data.role });
    revalidatePath("/admin/users");
    return { ok: true };
  });
}

export async function updateUserAction(id: string, change: { role?: AdminRole; active?: boolean; signOutEverywhere?: boolean }) {
  return guarded<object>(["admin"], async (actor) => {
    if (!/^[a-f0-9]{24}$/.test(id)) return { ok: false, error: "Invalid id." };
    if (id === actor.id && (change.active === false || change.role === "reviewer")) {
      return { ok: false, error: "You can't deactivate or demote your own account." };
    }
    await connectDB();
    const user = await AdminUser.findById(id);
    if (!user) return { ok: false, error: "User not found." };
    if (change.role) user.role = z.enum(["admin", "reviewer"]).parse(change.role);
    if (typeof change.active === "boolean") user.active = change.active;
    // Any of these changes signs the user out everywhere.
    user.sessionVersion = (user.sessionVersion ?? 1) + 1;
    await user.save();
    await audit(actor.email, "user.update", user.email, { role: change.role, active: change.active, signOutEverywhere: Boolean(change.signOutEverywhere) });
    revalidatePath("/admin/users");
    return { ok: true };
  });
}

// ─── AI settings (report writer) ───────────────────────────────────────────

export async function saveAiSettingsAction(input: unknown): Promise<ActionResult> {
  return guarded(["admin"], async (actor): Promise<ActionResult> => {
    const { AiSettingsSchema, saveAiSettings } = await import("@/lib/aiSettings");
    const parsed = AiSettingsSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Please fix the highlighted fields.",
        issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      };
    }
    await saveAiSettings(parsed.data, actor.email);
    await audit(actor.email, "ai.settings", "ai", parsed.data);
    revalidatePath("/admin/ai");
    return { ok: true };
  });
}
