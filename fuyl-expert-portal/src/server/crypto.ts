import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { env } from "./env";

export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url");
export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

/** A new string id, e.g. "exp_Qm3x…". */
export const newId = (prefix: string) => `${prefix}_${randomBytes(9).toString("base64url")}`;

/** Six digits, uniformly random. */
export const otpCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");

/** Keyed hash, so a leaked OTP collection can't be brute-forced offline. */
export const hmac = (value: string) => createHmac("sha256", env().SESSION_SECRET).update(value).digest("hex");

export function safeEqualHex(a: string, b: string): boolean {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === y.length && timingSafeEqual(x, y);
}

/* AES-256-GCM for PAN and bank account numbers. Format: v1.<iv>.<tag>.<data> (base64url). */

const key = () => Buffer.from(env().PII_ENCRYPTION_KEY, "base64");

export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

export function decrypt(box: string): string {
  const [v, iv, tag, data] = box.split(".");
  if (v !== "v1") throw new Error("Unknown ciphertext version");
  const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(data, "base64url")), d.final()]).toString("utf8");
}

/**
 * Stable keyed hash of a customer's phone, email or address, so orders can
 * be matched to leads and to experts' own details without storing them
 * (spec: orders keep a "customer hash"). Keyed with the PII key, which never rotates.
 */
export function customerHash(kind: "phone" | "email" | "address", value: string): string {
  const norm =
    kind === "phone"
      ? value.replace(/\D/g, "").slice(-10)
      : kind === "email"
        ? value.trim().toLowerCase()
        : value.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!norm) return "";
  return createHmac("sha256", key()).update(`${kind}:${norm}`).digest("hex");
}
