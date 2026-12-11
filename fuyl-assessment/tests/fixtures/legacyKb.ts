import type { KnowledgeBase } from "@/engine";
import { seedKnowledgeBase } from "@/kb";
import { LEGACY_QUESTIONS } from "./legacyQuestions";

/**
 * The seed knowledge base with the old (pre-concern) question set and no
 * concern library: what older published versions looked like.
 */
export function legacyKnowledgeBase(): KnowledgeBase {
  const kb = seedKnowledgeBase();
  delete kb.concerns;
  return { ...kb, questions: LEGACY_QUESTIONS };
}
