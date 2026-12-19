/**
 * Calls the app's scheduled job every minute: releases expired holds,
 * sends call reminders and outcome prompts, and retries failed messages.
 * In production, point your scheduler (Vercel Cron, a cron job, Cloud
 * Scheduler) at GET /api/cron with "Authorization: Bearer $CRON_SECRET"
 * instead of running this.
 *
 *   npm run cron        (APP_URL and CRON_SECRET from .env.local)
 */
const base = process.env.APP_URL ?? "http://localhost:3005";
const secret = process.env.CRON_SECRET;
const once = process.argv.includes("--once");

async function tick() {
  try {
    const res = await fetch(new URL("/api/cron", base), { headers: secret ? { authorization: `Bearer ${secret}` } : {} });
    const body = await res.text();
    console.log(`${new Date().toISOString()} ${res.status} ${body.slice(0, 300)}`);
  } catch (err) {
    console.error(`${new Date().toISOString()} cron call failed: ${err instanceof Error ? err.message : err}`);
  }
}

await tick();
if (!once) setInterval(tick, 60_000);
