import { connectDB } from "@/lib/db";
import { readJson } from "@/lib/api";
import { clientIp, rateLimit } from "@/lib/rateLimit";
import { FunnelEvent } from "@/models/std";

export const dynamic = "force-dynamic";

/** Funnel steps the browser may report. Anonymous: a random id per visit, never contact details. */
const STEPS = new Set(["landing", "start", "screen", "under18", "contact_view", "submit", "report_view", "pdf_download", "share"]);
const ID = /^[A-Za-z0-9_+-]{1,40}$/;
const clean = (v: unknown, max = 60) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);

/** Best-effort analytics: always answers 204, so a blocked or failed write never disturbs the quiz. */
export async function POST(req: Request) {
  if (!rateLimit(`std-event:${clientIp(req)}`, 300, 60 * 60_000).ok) return new Response(null, { status: 204 });
  const b = await readJson<Record<string, unknown>>(req, 2048);
  const sid = clean(b?.sid, 64);
  const step = clean(b?.step, 20);
  if (!b || !sid || !/^[A-Za-z0-9_-]{8,64}$/.test(sid) || !step || !STEPS.has(step)) return new Response(null, { status: 204 });
  const screen = clean(b.screen, 40);
  const company = clean(b.company, 24)?.toUpperCase();
  try {
    await connectDB();
    const doc = {
      sid,
      step,
      ...(screen && ID.test(screen) ? { screen } : {}),
      ...(company && /^[A-Z0-9_-]{2,24}$/.test(company) ? { company } : {}),
      ...(clean(b.source) ? { source: clean(b.source) } : {}),
      ...(clean(b.campaign) ? { campaign: clean(b.campaign) } : {}),
    };
    // One row per visit, step and screen: going back and forth doesn't inflate the funnel.
    await FunnelEvent.updateOne({ sid, step, screen: doc.screen ?? null }, { $setOnInsert: { ...doc, at: new Date() } }, { upsert: true });
  } catch (e) {
    console.warn("[std-event]", e instanceof Error ? e.message : e);
  }
  return new Response(null, { status: 204 });
}
