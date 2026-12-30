import { fail, readJson, serverError } from "@/lib/api";
import { matchByPhone } from "@/std/share";
import { noStore, partnerGuard } from "../guard";

export const dynamic = "force-dynamic";

/**
 * POST { phone } (E.164, already verified by the portal's WhatsApp code) →
 * a pending hand-off for that number's most recent report, which the person
 * can then choose to share. Nothing is shared until they do.
 */
export async function POST(req: Request) {
  const denied = partnerGuard(req);
  if (denied) return denied;
  const body = await readJson<{ phone?: unknown }>(req);
  if (!body || typeof body.phone !== "string") return fail("Invalid request.");
  try {
    const m = await matchByPhone(body.phone);
    return m ? Response.json({ ok: true, ...m }, { headers: noStore }) : fail("No report for this number.", 404);
  } catch (e) {
    return serverError("partner-match", e);
  }
}
