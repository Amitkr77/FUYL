import { fail, json, readJson, serverError } from "@/lib/api";
import { getAdmin } from "@/lib/admin/auth";
import { getAssistedSettings } from "@/lib/assisted";
import { verifyHuman } from "@/lib/humanCheck";
import { clientIp, rateLimitShared } from "@/lib/rateLimit";
import { SubmitSchema } from "@/std/contact";
import { submitAssessment } from "@/std/service";

export const dynamic = "force-dynamic";

/**
 * Standard assessment, contact step: the finished answers plus name, WhatsApp,
 * email and consent. Returns the report link token (score shows straight away;
 * the written sections follow in the background), or the limit message (R20).
 */
export async function POST(req: Request) {
  const ip = clientIp(req);
  if (!(await getAssistedSettings()).standardEnabled && !(await getAdmin())) {
    return fail("This assessment isn't available right now.", 403, { code: "OFF" });
  }
  if (!(await rateLimitShared(`std-submit:${ip}`, 8, 60 * 60_000)).ok) {
    return fail("Too many reports from this connection. Please try again later.", 429, { code: "RATE_LIMITED" });
  }
  const raw = await readJson(req, 32_768);
  const parsed = SubmitSchema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const contactField = first && (first.path[0] === "contact" || first.path[0] === "consent");
    return fail(contactField ? first.message : "Some answers look wrong. Please go back and check them.", 400, { code: "INVALID", field: first?.path.join(".") });
  }
  const human = await verifyHuman({ hp: parsed.data.hp, human: parsed.data.human, ip, action: "report" });
  if (!human.ok) return fail(human.error, 403, { code: "HUMAN" });
  try {
    const outcome = await submitAssessment(parsed.data);
    if (outcome.kind === "invalid") return fail(outcome.error, 400, { code: "INVALID" });
    return json({ ok: true, ...outcome });
  } catch (e) {
    return serverError("std-submit", e);
  }
}
