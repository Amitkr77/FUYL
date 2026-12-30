import { fail, serverError } from "@/lib/api";
import { readHandoff } from "@/std/share";
import { noStore, partnerGuard } from "../guard";

export const dynamic = "force-dynamic";

/** GET ?ref=… → prefill for the booking form (name, email, phone, when the assessment was taken, score). */
export async function GET(req: Request) {
  const denied = partnerGuard(req);
  if (denied) return denied;
  try {
    const h = await readHandoff(new URL(req.url).searchParams.get("ref") ?? "");
    return h ? Response.json({ ok: true, ...h }, { headers: noStore }) : fail("Unknown or expired reference.", 404);
  } catch (e) {
    return serverError("partner-handoff", e);
  }
}
