"use server";

import { redirect } from "next/navigation";
import type { Availability } from "@/lib/domain/types";
import { toE164 } from "@/lib/phone";
import type { ActionResult } from "./actions";
import { audit } from "./audit";
import { newId } from "./crypto";
import { connectDB } from "./db";
import { ExpertModel } from "./models";
import { issueOtp, verifyOtp } from "./otp";
import { requestMeta } from "./rate-limit";
import { createSession, destroySession, homeFor } from "./session";

const NEW_EXPERT_AVAILABILITY: Availability = {
  acceptingConsultations: false,
  weekly: { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] },
  overrides: [],
  rules: { slotMinutes: 20, bufferMinutes: 10, maxPerDay: 6, minNoticeHours: 12, horizonDays: 14 },
};

export async function requestLoginOtp(rawPhone: string): Promise<ActionResult> {
  const phone = toE164(rawPhone);
  if (!phone) return { ok: false, error: "Enter a 10-digit Indian mobile number." };
  const { ip } = await requestMeta();
  const r = await issueOtp("login", phone, ip);
  if (!r.ok) return r;
  return { ok: true, message: r.undelivered ? "WhatsApp couldn't deliver the code" : "Code sent on WhatsApp", devCode: r.devCode };
}

/** Verify the code, then sign in, creating a draft profile on first login. Redirects on success. */
export async function verifyLogin(rawPhone: string, code: string, next?: string): Promise<ActionResult> {
  const phone = toE164(rawPhone);
  if (!phone) return { ok: false, error: "Enter a 10-digit Indian mobile number." };
  const v = await verifyOtp("login", phone, code.trim());
  if (!v.ok) return v;

  await connectDB();
  const meta = await requestMeta();
  let expert = await ExpertModel.findOne({ phone }).lean<{ _id: string; status: string; archivedAt?: Date }>();
  if (!expert) {
    const _id = newId("exp");
    // Upsert, so two tabs verifying at once can't create two profiles.
    await ExpertModel.updateOne(
      { phone },
      { $setOnInsert: { _id, phone, status: "draft", offerFlow: true, availability: NEW_EXPERT_AVAILABILITY } },
      { upsert: true },
    );
    expert = await ExpertModel.findOne({ phone }).lean<{ _id: string; status: string; archivedAt?: Date }>();
    await audit({ actor: expert!._id, action: "expert.signup", object: expert!._id, ip: meta.ip });
  }
  if (expert!.archivedAt) return { ok: false, error: "This account is closed. Please contact FUYL." };
  if (expert!.status === "suspended") return { ok: false, error: "This account is suspended. Please contact FUYL." };

  await createSession(expert!._id, meta);
  await audit({ actor: expert!._id, action: "expert.login", object: expert!._id, ip: meta.ip });

  const home = homeFor(expert as { status: "draft" });
  // Only same-site paths are honoured, and only for approved experts.
  const safeNext = next && /^\/(?!\/)[\w\-/?=&.]*$/.test(next) && home === "/dashboard" ? next : home;
  redirect(safeNext);
}

export async function logout(): Promise<void> {
  await destroySession();
  redirect("/login");
}
