import { describe, expect, it } from "vitest";
import { checkKnowledgeBase, nextStep, type Answers } from "@/engine";
import { seedKnowledgeBase } from "@/kb";
import { upgradeDraft } from "@/kb/upgrade";
import { legacyKnowledgeBase } from "../fixtures/legacyKb";

/** kb:upgrade on a draft that looks like prod before the concern-based assessment. */
describe("kb:upgrade → concern-based assessment", () => {
  const seed = seedKnowledgeBase();
  const old = legacyKnowledgeBase();
  const r = upgradeDraft(old, {}, seed);

  it("ends with the seed's questions and the concern library, and would publish", () => {
    expect(r.problems).toEqual([]);
    expect(r.kb.questions.map((q) => q.key).sort()).toEqual(seed.questions.map((q) => q.key).sort());
    expect(r.kb.concerns).toEqual(seed.concerns);
    expect(checkKnowledgeBase(r.kb).filter((i) => i.severity === "error")).toEqual([]);
  });

  it("keeps gut_freq (it's a new question again), and lists every change", () => {
    expect(r.kb.questions.some((q) => q.key === "gut_freq")).toBe(true);
    expect(r.changes).toContain('- question "checkin" (retired)');
    expect(r.changes).toContain('+ question "concern_sleep" (new)');
    expect(r.changes.some((c) => c.startsWith('~ question "priorities"'))).toBe(true);
    expect(r.changes.some((c) => c.startsWith("+ concern library"))).toBe(true);
  });

  it("marks every added or changed question for review", () => {
    for (const k of ["concern_sleep", "fruit_veg", "priorities", "sleep_hours"]) expect(r.reviews[`question:${k}`]?.status, k).toBe("draft");
  });

  it("the upgraded draft runs the new flow to completion", () => {
    const answers: Answers = {};
    for (let i = 0; i < 60; i++) {
      const s = nextStep(r.kb, answers);
      if (s.kind !== "question") {
        expect(s.kind).toBe("complete");
        return;
      }
      const q = s.question;
      answers[q.key] =
        q.type === "text"
          ? { text: "Sam" }
          : q.type === "number"
            ? { number: q.key === "height" ? 170 : q.key === "weight" ? 65 : 30 }
            : { values: [q.key === "priorities" ? "sleep" : q.key === "sex" ? "male" : q.options![0].value] };
    }
    throw new Error("did not finish");
  });

  it("keeps questions the team added, and reports retired ones still in use", () => {
    const custom = { ...old, questions: [...old.questions, { ...old.questions.find((q) => q.key === "work")!, key: "team_q", showIf: { answer: "sun", in: ["lots"] } }] };
    const res = upgradeDraft(custom as typeof old, {}, seed);
    expect(res.kb.questions.some((q) => q.key === "team_q")).toBe(true);
    expect(res.problems.some((p) => p.includes('"sun"') && p.includes("team_q"))).toBe(true);
  });

  it("running it again changes nothing", () => {
    const again = upgradeDraft(r.kb, r.reviews, seed);
    expect(again.changes).toEqual([]);
    expect(again.problems).toEqual([]);
  });
});
