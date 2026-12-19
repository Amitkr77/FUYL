import { timingSafeEqual } from "node:crypto";
import { runCron } from "@/server/cron";
import { env, isDev } from "@/server/env";

/** Call every 5 minutes (Vercel Cron, a server crontab, or `npm run cron` locally) with Authorization: Bearer CRON_SECRET. */
async function handle(req: Request) {
  const secret = env().CRON_SECRET;
  const given = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const ok = secret ? given.length === secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret)) : isDev();
  if (!ok) return Response.json({ error: "Unauthorized" }, { status: 401 });
  return Response.json({ ok: true, ...(await runCron()) });
}

export const GET = handle;
export const POST = handle;
