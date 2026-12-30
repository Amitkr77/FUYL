import { fail, serverError } from "@/lib/api";
import { summaryForBooking } from "@/std/share";
import { noStore, partnerGuard } from "../guard";

export const dynamic = "force-dynamic";

/** GET ?booking=… → the summary the assigned expert sees (404 not shared, 410 withdrawn or deleted). */
export async function GET(req: Request) {
  const denied = partnerGuard(req);
  if (denied) return denied;
  try {
    const r = await summaryForBooking(new URL(req.url).searchParams.get("booking") ?? "");
    return r.ok ? Response.json(r, { headers: noStore }) : fail(r.reason, r.status, { reason: r.reason });
  } catch (e) {
    return serverError("partner-summary", e);
  }
}
