import { json } from "@/lib/api";
import { clientIp, rateLimit } from "@/lib/rateLimit";
import { ensureReady, reportByToken } from "@/std/service";

export const dynamic = "force-dynamic";

/** The report page polls this while the written sections are being prepared. */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  if (!rateLimit(`std-poll:${clientIp(req)}`, 120, 10 * 60_000).ok) return json({ ok: false, status: "writing" }, 429);
  const { token } = await params;
  const doc = await reportByToken(token);
  if (!doc) return json({ ok: false, error: "This report link isn't valid." }, 404);
  const ready = doc.status === "ready" || Boolean(await ensureReady(doc.toObject()));
  return json({ ok: true, status: ready ? "ready" : "writing" });
}
