import { cronAuthorised } from "@/lib/cron";
import { checkBounces } from "@/std/bounces";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Daily email-bounce check: reads Gmail's bounce notifications (read-only) and
 * marks the matching report emails as bounced. Called by Vercel Cron with
 * `Authorization: Bearer <CRON_SECRET>`.
 */
async function handle(req: Request) {
  if (!cronAuthorised(req)) return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  try {
    const run = await checkBounces();
    console.info("[bounces]", JSON.stringify(run));
    return Response.json({ ok: true, ...run });
  } catch (err) {
    console.error("[bounces] failed", err instanceof Error ? err.message : err);
    return Response.json({ ok: false, error: "Bounce check failed" }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
