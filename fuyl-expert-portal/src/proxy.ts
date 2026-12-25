import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE = "fuyl_expert_sid";
const ADMIN_COOKIE = "fuyl_admin_sid";

/** Paths that need a session cookie (see the gate below). /join is open: signed out, it starts with the mobile number step. */
const SIGNED_IN = ["/dashboard", "/consultations", "/earnings", "/recommend", "/content", "/profile", "/api/documents", "/api/photo", "/api/earnings.csv"];
const under = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(prefix + "/");

/** Machine callers that bring their own secret, so the demo password must not block them. */
const NO_SITE_PASSWORD = ["/api/webhooks", "/api/cron"];

/**
 * Demo deployments: when DEMO_PASSWORD is set, every page asks for it once
 * (the browser's own sign-in prompt; any username). Codes are shown on screen
 * in demo mode, so without this anyone with the link could sign in as anyone.
 */
function sitePassword(req: NextRequest): NextResponse | null {
  const password = process.env.DEMO_PASSWORD;
  if (!password || NO_SITE_PASSWORD.some((p) => under(req.nextUrl.pathname, p))) return null;
  const header = req.headers.get("authorization") ?? "";
  if (header.startsWith("Basic ")) {
    try {
      const decoded = atob(header.slice(6));
      const given = decoded.slice(decoded.indexOf(":") + 1);
      if (given.length === password.length && safeEqual(given, password)) return null;
    } catch {
      // malformed header: ask again
    }
  }
  return new NextResponse("This FUYL demo is password protected.", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="FUYL demo", charset="UTF-8"', "Cache-Control": "no-store" },
  });
}

function safeEqual(a: string, b: string) {
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function proxy(req: NextRequest) {
  const blocked = sitePassword(req);
  if (blocked) return blocked;
  const { pathname } = req.nextUrl;
  // The bare address is for customers arriving from fuyl.in: straight to the booking form (UTM tags kept).
  // Signed-in experts go to their dashboard, which sends anyone not yet approved on to their application.
  // Temporary, so browsers don't remember it if this changes.
  if (pathname === "/") {
    const url = req.nextUrl.clone();
    if (req.cookies.get(SESSION_COOKIE)?.value) {
      url.pathname = "/dashboard";
      url.search = "";
    } else url.pathname = "/book";
    return NextResponse.redirect(url, 307);
  }
  const isAdmin = under(pathname, "/admin") || pathname.startsWith("/api/admin/");
  if (!isAdmin && !SIGNED_IN.some((p) => under(pathname, p))) return NextResponse.next();
  return signedIn(req, isAdmin);
}

/**
 * Optimistic gate for signed-in areas: no session cookie → /login (or 401
 * for APIs). Every page and action still validates the session against the
 * database (src/server/session.ts); this only saves a render.
 */
function signedIn(req: NextRequest, isAdmin: boolean) {
  const { pathname, search } = req.nextUrl;
  if (isAdmin) {
    if (pathname === "/admin/login" || req.cookies.get(ADMIN_COOKIE)?.value) {
      const res = NextResponse.next();
      res.headers.set("Cache-Control", "private, no-store");
      res.headers.set("X-Robots-Tag", "noindex, nofollow");
      res.headers.set("X-Frame-Options", "DENY");
      return res;
    }
    if (pathname.startsWith("/api/")) return NextResponse.json({ ok: false, error: "Admin sign-in required" }, { status: 401 });
    const url = req.nextUrl.clone();
    url.pathname = "/admin/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  if (req.cookies.get(SESSION_COOKIE)?.value) {
    const res = NextResponse.next();
    res.headers.set("Cache-Control", "private, no-store");
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    return res;
  }
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ ok: false, error: "Sign in required" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = pathname === "/dashboard" ? "" : `?next=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(url);
}

export const config = {
  // Everything except build assets, so the demo password covers every page.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon|apple-icon|manifest).*)"],
};
