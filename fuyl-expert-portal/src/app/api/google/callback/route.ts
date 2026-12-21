import { cookies } from "next/headers";
import { connectDB } from "@/server/db";
import { audit } from "@/server/audit";
import { connectGoogle } from "@/server/calendar";
import { STATE_COOKIE, STATE_PATH, readState } from "@/server/google-oauth-state";
import { AdminModel } from "@/server/models";

/**
 * Google sends the browser back here after "Connect Google account". This
 * route sits outside /api/admin because the admin cookie (SameSite=Strict)
 * isn't sent on a redirect from Google; the signed state cookie identifies
 * the super admin instead.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const jar = await cookies();
  const adminId = readState(jar.get(STATE_COOKIE)?.value, url.searchParams.get("state"));
  jar.set(STATE_COOKIE, "", { path: STATE_PATH, maxAge: 0 });
  if (!adminId) return back("error", "The sign-in link expired or didn't match. Start again from Settings.");
  if (url.searchParams.get("error")) return back("error", "Google access wasn't granted.");
  await connectDB();
  const admin = await AdminModel.findById(adminId).lean<{ role?: string; active?: boolean }>();
  if (!admin || admin.role !== "super_admin" || admin.active === false) return back("error", "Only a super admin can connect Google.");
  try {
    const { email } = await connectGoogle(url.searchParams.get("code") ?? "", adminId);
    await audit({ actor: adminId, action: "google.connected", object: "google_calendar", after: { email } });
    return back("connected");
  } catch (err) {
    console.error("[calendar] connect failed", err);
    return back("error", err instanceof Error ? err.message : "Google sign-in failed.");
  }
}

/**
 * A plain page that navigates on to Settings. A script-driven navigation from
 * our own page counts as same-site, so the Strict admin cookie is sent; a
 * direct redirect from here would still count as coming from Google.
 */
function back(result: "connected" | "error", message?: string) {
  const target = `/admin/settings?google=${result}${message ? `&reason=${encodeURIComponent(message)}` : ""}`;
  const html = `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>Google Calendar</title>
<p style="font-family:system-ui;padding:2rem">Returning to FUYL settings… <a href="${target.replace(/&/g, "&amp;")}">Continue</a></p>
<script>location.replace(${JSON.stringify(target)})</script>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}
