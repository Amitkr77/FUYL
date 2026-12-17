import "server-only";
import { headers } from "next/headers";

/**
 * Whether cookies get the Secure flag: in production, unless this request
 * came in over plain http (only the local test server — Vercel is always
 * https). Safari/WebKit drops Secure cookies sent over http, which would break
 * the session there.
 */
export async function secureCookies(): Promise<boolean> {
  if (process.env.NODE_ENV !== "production") return false;
  const proto = (await headers()).get("x-forwarded-proto")?.split(",")[0]?.trim();
  return proto !== "http";
}
