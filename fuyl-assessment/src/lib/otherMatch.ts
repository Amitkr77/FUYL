import "server-only";
import type { Answers, KnowledgeBase } from "@/engine";
import { otherMatchRequest, parseOtherMatch, wordMatch } from "@/chat/otherMatch";
import { getAssistedSettings } from "@/lib/assisted";
import { aiFor, snapshot } from "@/lib/chat";

/**
 * Match what the person typed under "Something else" to concerns in the
 * library, once, when the report is created. Uses the AI settings from
 * /admin → Assisted assessment (model and daily cap); if AI is off, over the
 * cap or fails, falls back to a word match. Never throws.
 */
export async function matchOtherConcerns(kb: KnowledgeBase, answers: Answers): Promise<string[]> {
  const text = answers.priorities_other?.text?.trim();
  const concerns = kb.concerns ?? [];
  if (!text || !concerns.length) return [];
  try {
    const ai = aiFor(snapshot(await getAssistedSettings()));
    if (ai) return parseOtherMatch(concerns, await ai.json(otherMatchRequest(concerns, text)));
  } catch {
    /* AI unavailable → word match */
  }
  return wordMatch(concerns, text);
}
