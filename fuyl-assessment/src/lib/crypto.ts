import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url");
export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

/**
 * Secrets saved from the admin panel (e.g. the WhatsApp access token) are
 * stored encrypted with AES-256-GCM. The key comes from SESSION_SECRET, so if
 * that secret changes, saved secrets can't be read and must be entered again.
 */
const secretKey = (sessionSecret: string) => createHash("sha256").update(`fuyl-stored-secret:${sessionSecret}`).digest();

export function encryptSecret(plain: string, sessionSecret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secretKey(sessionSecret), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

/** Null if the value is malformed or was encrypted with a different SESSION_SECRET. */
export function decryptSecret(stored: string, sessionSecret: string): string | null {
  const [v, iv, tag, data] = stored.split(".");
  if (v !== "v1" || !iv || !tag || data === undefined) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", secretKey(sessionSecret), Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(data, "base64url")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}
