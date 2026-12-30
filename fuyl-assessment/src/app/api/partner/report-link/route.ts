import { fail, readJson, serverError } from "@/lib/api";
import { reportLinkForBooking } from "@/std/share";
import { noStore, partnerGuard } from "../guard";

export const dynamic = "force-dynamic";

/** POST { bookingId, viewer } → a full-report link that works for a few minutes; the viewing is logged. */
export async function POST(req: Request) {
  const denied = partnerGuard(req);
  if (denied) return denied;
  const body = await readJson<{ bookingId?: unknown; viewer?: unknown }>(req);
  if (!body || typeof body.bookingId !== "string" || typeof body.viewer !== "string" || !body.viewer.trim()) return fail("Invalid request.");
  try {
    const r = await reportLinkForBooking(body.bookingId, body.viewer.trim());
    return r.ok ? Response.json(r, { headers: noStore }) : fail("Not shared.", r.status);
  } catch (e) {
    return serverError("partner-report-link", e);
  }
}
