import { frontierView, type FlowState } from "@/flow/state";
import { json, serverError } from "@/lib/api";
import { getKnowledgeBase } from "@/lib/kb";
import { loadSession, sessionAnswers } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * Resume: current state of this browser's assisted (chat) session, or `null`.
 * (The old standard quiz that also started here was removed; the new standard
 * assessment lives in /assessment and keeps its answers in the browser.)
 */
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
