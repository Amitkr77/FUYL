import "server-only";
import { hmac, randomToken, safeEqualHex } from "./crypto";

/**
 * The "Connect Google account" round trip. The admin cookie is SameSite=Strict,
 * so it isn't sent when Google redirects back; instead a short-lived, signed,
 * SameSite=Lax cookie carries which super admin started the flow, and its
 * nonce must match Google's `state`.
 */
export const STATE_COOKIE = "fuyl_google_state";
export const STATE_PATH = "/api/google";
export const STATE_MAX_AGE = 600;

export function newState(adminId: string): { nonce: string; cookie: string } {
  const nonce = randomToken(18);
  return { nonce, cookie: `${nonce}.${adminId}.${hmac(`google:${nonce}:${adminId}`)}` };
}

/** The admin id, if the cookie is genuine and matches Google's state. */
export function readState(cookie: string | undefined, state: string | null): string | null {
  const [nonce, adminId, sig] = cookie?.split(".") ?? [];
  if (!nonce || !adminId || !sig || !state || nonce !== state) return null;
  return safeEqualHex(sig, hmac(`google:${nonce}:${adminId}`)) ? adminId : null;
}
