import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import type { ActiveExpert, Expert } from "@/lib/domain/types";
import { randomToken, sha256 } from "./crypto";
import { connectDB } from "./db";
import { ExpertModel, SessionModel } from "./models";
import { plain } from "./serialize";

export const SESSION_COOKIE = "fuyl_expert_sid";
const SESSION_DAYS = 30;

/** Secure cookies in production, unless served over plain http (local `next start`). */
export async function secure(): Promise<boolean> {
  if (process.env.NODE_ENV !== "production") return false;
  const proto = (await headers()).get("x-forwarded-proto")?.split(",")[0]?.trim();
  return proto !== "http";
}

/** Start a session for an expert. Call only from a Server Action or Route Handler. */
export async function createSession(expertId: string, meta: { ip: string; userAgent: string }) {
  await connectDB();
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await SessionModel.create({ _id: sha256(token), expertId, expiresAt, ...meta });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: await secure(),
    path: "/",
    maxAge: SESSION_DAYS * 86_400,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    await connectDB();
    await SessionModel.deleteOne({ _id: sha256(token) });
  }
  jar.delete(SESSION_COOKIE);
}

/** The signed-in expert for this request, or null. Cached per request. */
export const currentExpert = cache(async (): Promise<Expert | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  // Cookies are readable during runtime prefetch; the clock is not. Personal
  // data is rendered at request time only.
  await connection();
  await connectDB();
  const session = await SessionModel.findOne({ _id: sha256(token), expiresAt: { $gt: new Date() } }).lean();
  if (!session) return null;
  const doc = await ExpertModel.findById(session.expertId).lean();
  return doc ? plain<Expert>(doc) : null;
});

/** Any signed-in expert (draft included); otherwise to /login. */
export async function requireExpert(): Promise<Expert> {
  const e = await currentExpert();
  if (!e) redirect("/login");
  if (e.status === "suspended" || e.archivedAt) redirect("/login?suspended=1");
  return e;
}

/** An approved expert for the portal; drafts and reviews go to /join. */
export async function requireActiveExpert(): Promise<ActiveExpert> {
  const e = await requireExpert();
  if ((e.status !== "active" && e.status !== "paused") || !e.code || !e.refSlug || !e.commissionPlanId) redirect("/join");
  return e as ActiveExpert;
}

/** Where to send an expert after login. */
export const homeFor = (e: Pick<Expert, "status">) =>
  e.status === "active" || e.status === "paused" ? "/dashboard" : e.status === "under_review" ? "/join/welcome" : "/join";
