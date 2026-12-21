import { NextResponse } from "next/server";
import { currentAdmin } from "@/server/admin-session";
import { googleAuthUrl, oauthConfigured } from "@/server/calendar";
import { STATE_COOKIE, STATE_MAX_AGE, STATE_PATH, newState } from "@/server/google-oauth-state";
import { secure } from "@/server/session";

/** Super admins only: send the browser to Google's consent screen. */
export async function GET() {
  const admin = await currentAdmin();
  if (!admin || admin.role !== "super_admin") return new Response("Super admin sign-in required", { status: 403 });
  if (!oauthConfigured()) return new Response("GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET are not set", { status: 400 });
  const { nonce, cookie } = newState(admin.id);
  const res = NextResponse.redirect(googleAuthUrl(nonce));
  res.cookies.set(STATE_COOKIE, cookie, { httpOnly: true, sameSite: "lax", secure: await secure(), path: STATE_PATH, maxAge: STATE_MAX_AGE });
  res.headers.set("Cache-Control", "no-store");
  return res;
}
