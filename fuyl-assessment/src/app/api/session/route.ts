import { z } from "zod";
import { frontierView, type FlowState } from "@/flow/state";
import { fail, json, readJson, serverError } from "@/lib/api";
import { getKnowledgeBase, isAssessmentLive } from "@/lib/kb";
import { clientIp, rateLimitShared } from "@/lib/rateLimit";
import { verifyHuman } from "@/lib/humanCheck";
import { createSession, loadSession, sessionAnswers } from "@/lib/session";
import { CONSENT_VERSION } from "@/kb/copy";
import { getAssistedSettings } from "@/lib/assisted";

export const dynamic = "force-dynamic";

const utmField = z.string().trim().max(120).optional();
const StartBody = z.object({
  consent: z.literal(true, { errorMap: () => ({ message: "Please agree to continue." }) }),
  utm: z.object({ source: utmField, medium: utmField, campaign: utmField, content: utmField, term: utmField }).partial().optional(),
  /** Honeypot (must stay empty) and Turnstile token. */
  hp: z.string().max(200).optional(),
  human: z.string().max(2048).optional(),
});

/** Resume: current state of this browser's session (or `null` if none). */
export async function GET() {
  try {
    const session = await loadSession();
    if (!session || session.status === "submitted") return json({ state: null });
    const kb = await getKnowledgeBase();
    const answers = sessionAnswers(session);
    const state: FlowState = { view: frontierView(kb, answers, session.path), path: session.path };
    return json({ state, mode: session.mode ?? "standard" });
  } catch (err) {
    return serverError("session:get", err);
  }
}

/** Start a new assessment after consent. */
export async function POST(req: Request) {
  if (!(await rateLimitShared(`start:${clientIp(req)}`, 20, 10 * 60_000)).ok) return fail("Too many attempts. Please wait a few minutes.", 429);
  const body = StartBody.safeParse(await readJson(req));
  if (!body.success) return fail(body.error.issues[0]?.message ?? "Invalid request.", 400);
  const human = await verifyHuman({ hp: body.data.hp, human: body.data.human, ip: clientIp(req), action: "start" });
  if (!human.ok) return fail(human.error, 403, { code: "HUMAN_CHECK" });
  try {
    if (!(await isAssessmentLive())) return fail("The assessment isn't open yet. Please check back soon.", 503, { code: "NOT_LIVE" });
    // The standard assessment can be switched off in the admin (only the assisted one is offered then).
    if (!(await getAssistedSettings()).standardEnabled) return fail("Please use the assisted assessment.", 403, { code: "STANDARD_OFF" });
    const kb = await getKnowledgeBase();
    await createSession({ consentVersion: CONSENT_VERSION, kbVersion: kb.version, utm: body.data.utm });
    const state: FlowState = { view: frontierView(kb, {}, []), path: [] };
    return json({ state }, 201);
  } catch (err) {
    return serverError("session:post", err);
  }
}
