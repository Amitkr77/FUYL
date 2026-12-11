import { describe, expect, it } from "vitest";
import { nextStep, type Answers } from "@/engine";
import { applyAnswer, applyAnswers, frontierView, questionView } from "@/flow/state";
import { legacyKnowledgeBase as seedKnowledgeBase } from "../fixtures/legacyKb";

const kb = seedKnowledgeBase();

function answerAll(script: Record<string, unknown>) {
  let answers: Answers = {};
  let path: string[] = [];
  for (const [key, input] of Object.entries(script)) {
    const r = applyAnswer(kb, answers, path, key, input as never);
    if (!r.ok) throw new Error(`${key}: ${r.error}`);
    answers = r.answers;
    path = r.path;
  }
  return { answers, path };
}

describe("frontierView", () => {
  it("starts at the name question with no back target", () => {
    const v = frontierView(kb, {}, []);
    expect(v).toMatchObject({ kind: "question", question: { key: "name" } });
    expect(v.kind === "question" && v.backKey).toBeUndefined();
  });

  it("never leaks scoring internals to the browser", () => {
    const { answers, path } = answerAll({ name: { text: "Riya" }, sex: { values: ["female"] }, age: { number: 30 }, country: { values: ["in"] }, pregnancy: { values: ["no"] }, height: { number: 160 }, weight: { number: 58 } });
    const v = frontierView(kb, answers, path);
    expect(v.kind).toBe("question");
    const json = JSON.stringify(v);
    for (const leak of ['"effects"', '"flags"', '"reason"', '"showIf"', '"summary"', '"tier"', '"bands"']) expect(json).not.toContain(leak);
    expect(v.kind === "question" && v.question.prompt).toBe("Riya, what are your top priorities right now?");
  });
});

describe("applyAnswer", () => {
  it("rejects answers to questions that aren't available", () => {
    const r = applyAnswer(kb, {}, [], "diet", { values: ["veg"] });
    expect(r).toMatchObject({ ok: false, status: 409 });
  });

  it("rejects invalid answers with a readable message", () => {
    const r = applyAnswer(kb, {}, [], "name", { text: "" });
    expect(r).toMatchObject({ ok: false, status: 422, error: "Please fill this in." });
  });

  it("moves through the flow and records the path", () => {
    const { path } = answerAll({ name: { text: "Riya" }, sex: { values: ["male"] }, age: { number: 30 }, country: { values: ["in"] } });
    expect(path).toEqual(["name", "sex", "age", "country"]);
  });

  it("goes to the stop screen for under-19s, with Back to fix a typo", () => {
    const r = applyAnswer(kb, ...Object.values(answerAll({ name: { text: "A" }, sex: { values: ["male"] } })) as [Answers, string[]], "age", { number: 17 });
    expect(r.ok && r.state.view).toMatchObject({ kind: "stopped", backKey: "age" });
  });

  it("editing an earlier answer moves forward one step, not to the end", () => {
    const { answers, path } = answerAll({
      name: { text: "Riya" },
      sex: { values: ["male"] },
      age: { number: 30 },
      country: { values: ["in"] },
      height: { number: 175 },
      weight: { number: 70 },
      priorities: { values: ["energy"] },
      diet: { values: ["nonveg"] },
    });
    // Sex, age and country share a card: re-saving it moves on one step, to the next card (height & weight), pre-filled.
    const r = applyAnswers(kb, answers, path, [
      { key: "sex", input: { values: ["male"] } },
      { key: "age", input: { number: 30 } },
      { key: "country", input: { values: ["in"] } },
    ]);
    expect(r.ok && r.state.view).toMatchObject({ kind: "question", question: { key: "height" }, answer: { number: 175 } });
  });

  it("editing that opens a new branch drops stale answers and asks the new question next", () => {
    const { answers, path } = answerAll({
      name: { text: "Riya" },
      sex: { values: ["male"] },
      age: { number: 30 },
      country: { values: ["in"] },
      height: { number: 175 },
      weight: { number: 70 },
      priorities: { values: ["energy"] },
      diet: { values: ["veg"] },
      checkin: { values: ["none"] },
      activity: { values: ["light"] },
      sun: { values: ["some"] },
      screen: { values: ["<4"] },
      caffeine: { values: ["0-1"] },
      alcohol: { values: ["never"] },
      work: { values: ["desk"] },
      meals: { values: ["regular"] },
      water: { values: ["2+"] },
      diet_week: { grid: { grains: "d2", protein: "d1", veg: "d1", fruits: "d1" } },
    });
    // Switch focus from energy to sleep: sun and water only matter for energy here, so those answers are dropped.
    const r = applyAnswer(kb, answers, path, "priorities", { values: ["sleep"] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.answers.sun).toBeUndefined();
    expect(r.answers.water).toBeUndefined();
    expect(r.path).not.toContain("sun");
    // Answers still relevant to sleep are kept.
    expect(r.answers.caffeine).toEqual({ values: ["0-1"] });
  });

  it("switching diet keeps the food answers — the 4 rows are the same, only the protein examples change", () => {
    const { answers, path } = answerAll({
      name: { text: "Riya" },
      sex: { values: ["male"] },
      age: { number: 30 },
      country: { values: ["in"] },
      height: { number: 175 },
      weight: { number: 70 },
      priorities: { values: ["nutrients"] },
      diet: { values: ["veg"] },
      checkin: { values: ["none"] },
      activity: { values: ["light"] },
      sun: { values: ["some"] },
      work: { values: ["desk"] },
      meals: { values: ["regular"] },
      diet_week: { grid: { grains: "d2", protein: "d1", veg: "d1", fruits: "d1" } },
    });
    const r = applyAnswer(kb, answers, path, "diet", { values: ["nonveg"] });
    expect(r.ok && r.answers.diet_week).toEqual({ grid: { grains: "d2", protein: "d1", veg: "d1", fruits: "d1" } });
  });
});

describe("questionView", () => {
  it("shows an answered question pre-filled with the right back target", () => {
    const { answers, path } = answerAll({ name: { text: "Riya" }, sex: { values: ["female"] }, age: { number: 30 }, country: { values: ["in"] } });
    const v = questionView(kb, answers, path, "sex");
    expect(v).toMatchObject({ kind: "question", question: { key: "sex" }, answer: { values: ["female"] }, backKey: "name" });
  });

  it("refuses questions that are neither answered nor next", () => {
    expect(questionView(kb, {}, [], "medications")).toBeNull();
  });
});

describe("hardening", () => {
  it("rejects built-in property names as question keys instead of crashing", () => {
    for (const key of ["__proto__", "constructor", "toString", "hasOwnProperty", "valueOf"]) {
      expect(applyAnswer(kb, {}, [], key, { values: ["x"] })).toMatchObject({ ok: false, status: 409 });
      expect(questionView(kb, {}, [], key)).toBeNull();
    }
  });
});

describe("shared cards (several questions on one screen)", () => {
  const basics = { name: { text: "Riya" }, sex: { values: ["female"] }, age: { number: 30 }, country: { values: ["in"] } };

  const male = { name: { text: "Kabir" }, sex: { values: ["male"] }, age: { number: 30 }, country: { values: ["in"] } };

  it("height and weight come on one card", () => {
    const { answers, path } = answerAll(male);
    const v = frontierView(kb, answers, path);
    expect(v.kind === "question" && v.question.key).toBe("height");
    const companions = v.kind === "question" ? v.question.companions : undefined;
    expect(companions?.map((c) => c.key)).toEqual(["weight"]);
  });

  it("saves a whole card at once and moves past it", () => {
    const { answers, path } = answerAll(male);
    const r = applyAnswers(kb, answers, path, [
      { key: "height", input: { number: 172 } },
      { key: "weight", input: { number: 68 } },
    ]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.answers.weight).toEqual({ number: 68 });
    expect(r.path).toEqual(["name", "sex", "age", "country", "height", "weight"]);
    expect(r.state.view.kind === "question" && r.state.view.question.key).toBe("priorities");
  });

  it("rejects mixing questions from different cards", () => {
    const { answers, path } = answerAll(male);
    const r = applyAnswers(kb, answers, path, [
      { key: "height", input: { number: 172 } },
      { key: "diet", input: { values: ["veg"] } },
    ]);
    expect(r).toMatchObject({ ok: false, status: 400 });
  });

  it("Back to a card's second question shows the whole card, pre-filled", () => {
    const { answers, path } = answerAll({ ...male, height: { number: 172 }, weight: { number: 68 } });
    const v = questionView(kb, answers, path, "weight");
    expect(v?.kind === "question" && v.question.key).toBe("height");
    expect(v?.kind === "question" && v.question.companions?.[0]).toMatchObject({ key: "weight", answer: { number: 68 } });
  });

  it("a health area's follow-up appears on the same card once the answer calls for it", () => {
    // Walk to the sleep card with neutral answers (someone who prioritised sleep).
    const script: Answers = { ...basics, pregnancy: { values: ["no"] }, height: { number: 160 }, weight: { number: 58 }, priorities: { values: ["sleep"] }, diet: { values: ["veg"] }, checkin: { values: ["sleep"] } };
    let answers: Answers = {};
    for (let i = 0; i < 40; i++) {
      const s = nextStep(kb, answers);
      if (s.kind !== "question" || s.question.key === "sleep") break;
      const q = s.question;
      answers = {
        ...answers,
        [q.key]:
          script[q.key] ??
          (q.type === "grid"
            ? { grid: Object.fromEntries((q.rows ?? []).map((r) => [r.key, "d1"])) }
            : q.type === "number"
              ? { number: 30 }
              : { values: [q.options!.find((o) => o.exclusive)?.value ?? q.options![0].value] }),
      };
    }
    const v = frontierView(kb, answers, Object.keys(answers));
    expect(v.kind === "question" && v.question.key).toBe("sleep");
    const follow = v.kind === "question" ? v.question.companions?.find((c) => c.key === "sleep_hours") : undefined;
    expect(follow?.onlyIf?.key).toBe("sleep");
    expect(follow?.onlyIf?.in).toEqual(expect.arrayContaining(["falling", "waking", "unrested"]));
  });
});
