import "server-only";
import { hmac, otpCode, safeEqualHex } from "./crypto";
import { connectDB } from "./db";
import { showCodes } from "./env";
import { OtpModel } from "./models";
import { sendOtpMessage } from "./notify";
import { rateLimitShared } from "./rate-limit";

export type OtpPurpose = "login" | "agreement" | "booking" | "admin_login";

export const OTP_TTL_MS = 10 * 60_000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_MS = 30_000;

const keyOf = (purpose: OtpPurpose, phone: string) => `${purpose}:${phone}`;
const hashOf = (purpose: OtpPurpose, phone: string, code: string) => hmac(`${purpose}:${phone}:${code}`);

export type IssueResult = { ok: true; devCode?: string; undelivered?: boolean } | { ok: false; error: string };

/** Create (or replace) a one-time code and send it on WhatsApp. */
export async function issueOtp(purpose: OtpPurpose, phone: string, ip: string): Promise<IssueResult> {
  // In development every request comes from one machine (and tests reuse the sample numbers), so the limits are looser there.
  const dev = showCodes();
  if (!(await rateLimitShared(`otp:phone:${phone}`, dev ? 50 : 5, 60 * 60_000)).ok) return { ok: false, error: "Too many codes for this number. Try again in an hour." };
  if (!(await rateLimitShared(`otp:ip:${ip}`, dev ? 500 : 20, 60 * 60_000)).ok) return { ok: false, error: "Too many attempts from this network. Try again later." };

  await connectDB();
  const _id = keyOf(purpose, phone);
  const prev = await OtpModel.findById(_id).lean();
  if (prev && Date.now() - new Date(prev.sentAt).getTime() < OTP_RESEND_MS) {
    return { ok: false, error: "Please wait 30 seconds before asking for a new code." };
  }

  const code = otpCode();
  await OtpModel.updateOne(
    { _id },
    { $set: { codeHash: hashOf(purpose, phone, code), attempts: 0, sentAt: new Date(), expiresAt: new Date(Date.now() + OTP_TTL_MS) } },
    { upsert: true },
  );
  const delivery = await sendOtpMessage(phone, code, purpose);
  if (delivery.status === "failed") {
    // Development and the demo site show the code instead, so the sample (fake) numbers keep working once WhatsApp is live.
    if (showCodes()) {
      console.info(`[otp] WhatsApp couldn't deliver to ${phone} (${delivery.error}); showing the code on screen`);
      return { ok: true, devCode: code, undelivered: true };
    }
    await OtpModel.deleteOne({ _id });
    return { ok: false, error: "We couldn't send the code right now. Please try again shortly." };
  }
  // Development and the demo always show the code too: Meta accepts messages to numbers that aren't on
  // WhatsApp (like the sample ones) and only reports the failure later, after the person is already waiting.
  return { ok: true, devCode: showCodes() ? code : undefined };
}

export type VerifyResult = { ok: true } | { ok: false; error: string };

/** Check a code. Each code allows OTP_MAX_ATTEMPTS tries and works once. */
export async function verifyOtp(purpose: OtpPurpose, phone: string, code: string): Promise<VerifyResult> {
  if (!/^\d{6}$/.test(code)) return { ok: false, error: "Enter the 6-digit code." };
  await connectDB();
  const _id = keyOf(purpose, phone);
  // Count the attempt first, atomically, so parallel guesses can't exceed the limit.
  const doc = await OtpModel.findOneAndUpdate(
    { _id, attempts: { $lt: OTP_MAX_ATTEMPTS }, expiresAt: { $gt: new Date() } },
    { $inc: { attempts: 1 } },
    { returnDocument: "after" },
  ).lean();
  if (!doc) {
    const exists = await OtpModel.exists({ _id });
    return { ok: false, error: exists ? "Too many wrong tries or the code expired. Ask for a new code." : "That code expired. Ask for a new one." };
  }
  if (!safeEqualHex(doc.codeHash, hashOf(purpose, phone, code))) {
    const left = OTP_MAX_ATTEMPTS - doc.attempts;
    return { ok: false, error: left > 0 ? `That code didn't match. ${left} ${left === 1 ? "try" : "tries"} left.` : "Too many wrong tries. Ask for a new code." };
  }
  // Use the code up atomically: of two requests racing with the same code, only one gets it.
  const used = await OtpModel.deleteOne({ _id, codeHash: doc.codeHash });
  if (!used.deletedCount) return { ok: false, error: "That code was just used. Ask for a new one." };
  return { ok: true };
}
