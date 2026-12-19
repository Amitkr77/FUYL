import { z } from "zod";
import { nextStep } from "@/engine";
import { applyAnswer, applyAnswers, insightFor } from "@/flow/state";
import { fail, json, readJson, serverError } from "@/lib/api";
import { getKnowledgeBase } from "@/lib/kb";
import { clientIp, rateLimitShared } from "@/lib/rateLimit";
import { checkPace } from "@/lib/humanCheck";
import { loadSession, sessionAnswers } from "@/lib/session";

export const dynamic = "force-dynamic";

const Key = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,59}$/);
const InputSchema = z.object({
  values: z.array(z.string().max(60)).max(20).optional(),
  number: z.union([z.number(), z.string().max(10)]).optional(),
  text: z.string().max(200).optional(),
  grid: z
    .record(z.string().max(60), z.string().max(60))
    .refine((g) => Object.keys(g).length <= 30)
    .optional(),
});
/** One answer ({ key, input }), or a whole card at once ({ answers: [...] }). */
const AnswerBody = z.union([
  z.object({ key: Key, input: InputSchema }),
  z.object({ answers: z.array(z.object({ key: Key, input: InputSchema })).min(1).max(6) }),
]);

/** Answer the current question, or change an earlier answer. */
export async function POST(req: Request) {
  // Independent lookups run together (each is a database round trip), so an answer costs one wait, not four.
  const settle = <T,>(p: Promise<T>) => p.then((value) => ({ value }), (error: unknown) => ({ error }));
  const [limit, raw, loaded, kbLoaded] = await Promise.all([
    rateLimitShared(`answer:${clientIp(req)}`, 240, 10 * 60_000),
    readJson(req),
    settle(loadSession()),
    settle(getKnowledgeBase()),
  ]);
  if (!limit.ok) return fail("Too many requests. Please slow down.", 429);
  const body = AnswerBody.safeParse(raw);
  if (!body.success) return fail("Invalid answer.", 400);

  try {
    if ("error" in loaded) throw loaded.error;
    if ("error" in kbLoaded) throw kbLoaded.error;
    const session = loaded.value;
    if (!session) return fail("Your session has expired. Please start again.", 401, { code: "NO_SESSION" });
    // Only the assisted (chat) assessment answers here; the old standard quiz was retired.
    if (session.mode !== "assisted") return fail("This assessment has been replaced. Please start the new one.", 410, { code: "RETIRED" });
    if (session.status === "submitted") return fail("This assessment is finished. Start a new one to change answers.", 409, { code: "SUBMITTED" });

    const pace = checkPace(session);
    session.lastAnswerAt = new Date();
    session.fastStreak = pace.fastStreak;
    if (!pace.ok) {
      await session.save();
      return fail("Answers are coming in faster than a person can tap. Please slow down a little.", 429, { code: "TOO_FAST" });
    }

    const kb = kbLoaded.value;
    const items = "answers" in body.data ? body.data.answers : [{ key: body.data.key, input: body.data.input }];
    const r = items.length === 1 ? applyAnswer(kb, sessionAnswers(session), session.path, items[0].key, items[0].input) : applyAnswers(kb, sessionAnswers(session), session.path, items);
    if (!r.ok) return fail(r.error, r.status, "failedKey" in r && r.failedKey ? { key: r.failedKey } : undefined);

    session.answers = r.answers;
    session.markModified("answers");
    session.path = r.path;
    session.kbVersion = kb.version;
    // Status follows the frontier, not the view: after an edit the user may be
    // looking at an earlier question while the assessment is already complete.
    // Recomputed every time so a stop can be undone (e.g. a mistyped age).
    const step = nextStep(kb, r.answers);
    session.status = step.kind === "stopped" ? "stopped" : step.kind === "complete" ? "complete" : "active";
    session.stoppedRule = step.kind === "stopped" ? step.rule.key : undefined;
    if (step.kind === "complete") session.completedAt ??= new Date();
    await session.save();
    const insight = items.map((i) => insightFor(kb, i.key, r.answers[i.key])).find(Boolean);
    return json({ state: r.state, insight });
  } catch (err) {
    // Two answers raced (double-submit, or two tabs): the database's version
    // check rejected the later write, so nothing is corrupted. Tell the client
    // to reload the current state instead of reporting a server error.
    if (err instanceof Error && err.name === "VersionError") {
      return fail("Your answers were just updated in another tab or window. Loading the latest…", 409, { code: "STALE" });
    }
    return serverError("answer", err);
  }
}
