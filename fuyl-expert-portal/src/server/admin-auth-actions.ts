"use server";

import { redirect } from "next/navigation";
import { toE164 } from "@/lib/phone";
import type { ActionResult } from "./actions";
import { destroyAdminSession, createAdminSession } from "./admin-session";
import { audit } from "./audit";
import { connectDB } from "./db";
import { AdminModel } from "./models";
import { issueOtp, verifyOtp } from "./otp";
import { requestMeta } from "./rate-limit";

const GENERIC = "If this number belongs to a FUYL admin, a code is on its way.";

export async function requestAdminOtp(rawPhone: string): Promise<ActionResult> {
  const phone = toE164(rawPhone);
  if (!phone) return { ok: false, error: "Enter a 10-digit Indian mobile number." };
  await connectDB();
  const admin = await AdminModel.findOne({ phone, active: true }).lean();
  // Same answer either way, so the form doesn't reveal who is an admin.
  if (!admin) return { ok: true, message: GENERIC };
  const { ip } = await requestMeta();
  const r = await issueOtp("admin_login", phone, ip);
  if (!r.ok) return r;
  return { ok: true, message: GENERIC, devCode: r.devCode };
}

export async function verifyAdminLogin(rawPhone: string, code: string): Promise<ActionResult> {
  const phone = toE164(rawPhone);
  if (!phone) return { ok: false, error: "Enter a 10-digit Indian mobile number." };
  const v = await verifyOtp("admin_login", phone, code.trim());
  if (!v.ok) return v;
  await connectDB();
  const admin = await AdminModel.findOne({ phone, active: true }).lean<{ _id: string }>();
  if (!admin) return { ok: false, error: "That code isn't right." };
  const meta = await requestMeta();
  await createAdminSession(admin._id, meta);
  await audit({ actor: admin._id, action: "admin.login", object: admin._id, ip: meta.ip });
  redirect("/admin");
}

export async function adminLogout(): Promise<void> {
  await destroyAdminSession();
  redirect("/admin/login");
}
