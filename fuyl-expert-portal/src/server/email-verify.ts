import "server-only";
import { audit } from "./audit";
import { randomToken, sha256 } from "./crypto";
import { connectDB } from "./db";
import { env, showCodes } from "./env";
import { notify } from "./messaging";
import { ExpertModel, TokenModel } from "./models";

/** Email a 48-hour verification link (spec: "email verified by link"). */
export async function sendVerification(expert: { id: string; fullName: string; email: string }) {
  if (!expert.email) return;
  await connectDB();
  const token = randomToken(24);
  await TokenModel.deleteMany({ kind: "email_verify", subjectId: expert.id });
  await TokenModel.create({ _id: sha256(token), kind: "email_verify", subjectId: expert.id, data: { email: expert.email }, expiresAt: new Date(Date.now() + 48 * 3_600_000) });
  const verifyLink = new URL(`/verify-email/${token}`, env().APP_URL).toString();
  const r = await notify("expert.verify_email.email", expert.email, { name: expert.fullName.split(" ")[0] || "there", verifyLink }, { expertId: expert.id });
  // In development and demo mode emails are only recorded, so keep the link to show on screen (like login codes).
  if (showCodes() && r.status === "logged") await TokenModel.updateOne({ _id: sha256(token) }, { $set: { "data.devLink": verifyLink } });
}

/** Development/demo only: the unsent confirmation link, to show on screen. */
export async function devVerifyLink(expertId: string): Promise<string | undefined> {
  if (!showCodes()) return undefined;
  await connectDB();
  const t = await TokenModel.findOne({ kind: "email_verify", subjectId: expertId, usedAt: { $exists: false }, expiresAt: { $gt: new Date() } }).lean<{ data?: { devLink?: string } }>();
  return t?.data?.devLink;
}

export async function verifyEmailToken(token: string): Promise<{ ok: boolean; email?: string; already?: boolean }> {
  await connectDB();
  const t = await TokenModel.findOneAndUpdate(
    { _id: sha256(token), kind: "email_verify", expiresAt: { $gt: new Date() }, usedAt: { $exists: false } },
    { $set: { usedAt: new Date() } },
  ).lean();
  if (!t) {
    // Opened a second time (or first by a mail scanner): fine if that address is now confirmed.
    const used = await TokenModel.findOne({ _id: sha256(token), kind: "email_verify", usedAt: { $exists: true } }).lean<{ subjectId: string; data?: { email?: string } }>();
    const email = used?.data?.email;
    if (used && email && (await ExpertModel.exists({ _id: used.subjectId, email, emailVerifiedAt: { $exists: true } }))) return { ok: true, email, already: true };
    return { ok: false };
  }
  const email = String(t.data?.email ?? "");
  // Only if the expert still has that address.
  const res = await ExpertModel.updateOne({ _id: t.subjectId, email }, { $set: { emailVerifiedAt: new Date() } });
  if (res.modifiedCount) await audit({ actor: t.subjectId, action: "expert.email_verified", object: t.subjectId });
  return { ok: res.matchedCount > 0, email };
}
