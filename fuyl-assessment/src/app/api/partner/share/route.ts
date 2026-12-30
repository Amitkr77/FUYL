import { fail, readJson, serverError } from "@/lib/api";
import { attachBooking } from "@/std/share";
import { noStore, partnerGuard } from "../guard";

export const dynamic = "force-dynamic";

/** POST { ref, bookingId, slotStart } → the person booked and agreed to share: attach the booking. */
export async function POST(req: Request) {
  const denied = partnerGuard(req);
  if (denied) return denied;
  const body = await readJson<{ ref?: unknown; bookingId?: unknown; slotStart?: unknown }>(req);
  if (!body || typeof body.ref !== "string" || typeof body.bookingId !== "string" || typeof body.slotStart !== "string") return fail("Invalid request.");
  try {
    const r = await attachBooking(body.ref, body.bookingId, new Date(body.slotStart));
    return r.ok ? Response.json(r, { headers: noStore }) : fail(r.error, r.status);
  } catch (e) {
    return serverError("partner-share", e);
  }
}
