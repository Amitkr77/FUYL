import { cronAuthorised } from "@/lib/cron";
import { runRetention } from "@/std/retention";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Daily retention run for the standard assessment: answers and reports of people
 * without marketing consent are deleted 12 months on (anonymous counts stay).
 * Called by Vercel Cron with `Authorization: Bearer <CRON_SECRET>`.
 */
async function handle(req: Request) {
  if (!cronAuthorised(req)) return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  try {
    const run = await runRetention();
    console.info("[retention]", JSON.stringify(run));
    return Response.json({ ok: true, ...run });
  } catch (err) {
    console.error("[retention] failed", err);
    return Response.json({ ok: false, error: "Retention run failed" }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
