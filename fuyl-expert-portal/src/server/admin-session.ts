import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import type { AdminRole, AdminUser } from "@/lib/domain/types";
import { randomToken, sha256 } from "./crypto";
import { connectDB } from "./db";
import { AdminModel, AdminSessionModel } from "./models";
import { plain } from "./serialize";
import { secure } from "./session";

/** FUYL admin sessions: separate cookie, collection and a shorter life than experts'. */
export const ADMIN_COOKIE = "fuyl_admin_sid";
const ADMIN_SESSION_HOURS = 12;

export async function createAdminSession(adminId: string, meta: { ip: string; userAgent: string }) {
  await connectDB();
  const token = randomToken(32);
  await AdminSessionModel.create({ _id: sha256(token), adminId, expiresAt: new Date(Date.now() + ADMIN_SESSION_HOURS * 3_600_000), ...meta });
  (await cookies()).set(ADMIN_COOKIE, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: await secure(),
    path: "/",
    maxAge: ADMIN_SESSION_HOURS * 3600,
  });
}

export async function destroyAdminSession() {
  const jar = await cookies();
  const token = jar.get(ADMIN_COOKIE)?.value;
  if (token) {
    await connectDB();
    await AdminSessionModel.deleteOne({ _id: sha256(token) });
  }
  jar.delete(ADMIN_COOKIE);
}

export const currentAdmin = cache(async (): Promise<AdminUser | null> => {
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!token) return null;
  await connection();
  await connectDB();
  const s = await AdminSessionModel.findOne({ _id: sha256(token), expiresAt: { $gt: new Date() } }).lean();
  if (!s) return null;
  const a = await AdminModel.findById(s.adminId).lean();
  if (!a || !(a as { active?: boolean }).active) return null;
  return plain<AdminUser>(a);
});

/** A signed-in admin (any role); otherwise to /admin/login. */
export async function requireAdmin(role: AdminRole = "admin"): Promise<AdminUser> {
  const a = await currentAdmin();
  if (!a) redirect("/admin/login");
  if (role === "super_admin" && a.role !== "super_admin") redirect("/admin?denied=1");
  return a;
}

/** For server actions: the admin, or an error result instead of a redirect. */
export async function adminFor(role: AdminRole = "admin"): Promise<AdminUser | { error: string }> {
  const a = await currentAdmin();
  if (!a) return { error: "Your admin session has ended. Please sign in again." };
  if (role === "super_admin" && a.role !== "super_admin") return { error: "Only a super admin can do this." };
  return a;
}
