import { secureCookies } from "@/lib/cookieSecure";
import { SESSION_COOKIE } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * "Retake": forget this browser's assessment so the next start is a fresh one.
 * The finished report stays available at its own link (it isn't tied to the
 * session). A POST from the report's Retake button (same-origin only — /api/*
 * goes through the bot guard), answered with a redirect to the welcome screen.
 *
 * The redirect is relative ("/"): the CSP's form-action 'self' also applies to
 * where a form's redirect lands, and an absolute URL built from the server's
 * view of its own host (e.g. localhost vs 127.0.0.1, or an internal host on
 * the platform) can look cross-site to the browser and be blocked.
 */
export async function POST() {
  const secure = (await secureCookies()) ? "; Secure" : "";
  return new Response(null, {
    status: 303,
    headers: {
      Location: "/",
      "Set-Cookie": `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure}`,
      "Cache-Control": "no-store",
    },
  });
}
