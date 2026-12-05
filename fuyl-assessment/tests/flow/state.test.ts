import { describe, expect, it } from "vitest";
import { nextStep, type Answers } from "@/engine";
import { applyAnswer, applyAnswers, frontierView, questionView } from "@/flow/state";
import { seedKnowledgeBase } from "@/kb";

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
    const { answers, path } = answerAll({ name: { text: "Riya" }, sex: { values: ["female"] }, age: { number: 30 }, country: { values: ["in"] }, state: { values: ["delhi"] }, pregnancy: { values: ["no"] }, height: { number: 160 }, weight: { number: 58 } });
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
    const { path } = answerAll({ name: { text: "Riya" }, sex: { values: ["male"] }, age: { number: 30 } });
    expect(path).toEqual(["name", "sex", "age"]);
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
      state: { values: ["delhi"] },
      height: { number: 175 },
      weight: { number: 70 },
      priorities: { values: ["energy"] },
      diet: { values: ["nonveg"] },
    });
    // Sex and age share a card: re-saving it moves on one step, to the next card (where you live), pre-filled.
    const r = applyAnswers(kb, answers, path, [
      { key: "sex", input: { values: ["male"] } },
      { key: "age", input: { number: 30 } },
    ]);
    expect(r.ok && r.state.view).toMatchObject({ kind: "question", question: { key: "country" }, answer: { values: ["in"] } });
  });

  it("editing that opens a new branch drops stale answers and asks the new question next", () => {
    const { answers, path } = answerAll({
      name: { text: "Riya" },
      sex: { values: ["male"] },
      age: { number: 30 },
      country: { values: ["in"] },
      state: { values: ["delhi"] },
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
      diet_week: { grid: { rice: "d1", wheat: "d1", dairy: "d1", pulses: "d1", greens: "w3", veg: "d1", fruits: "d1", nuts: "w1", millets: "w1", outside: "w1", sweets: "w1" } },
    });
    // Switch to non-veg: the grid gains eggs and meat rows, so its old (incomplete) answer is dropped and it's asked again.
    const r = applyAnswer(kb, answers, path, "diet", { values: ["nonveg"] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.answers.diet_week).toBeUndefined();
    expect(r.path).not.toContain("diet_week");
  });
});

describe("questionView", () => {
  it("shows an answered question pre-filled with the right back target", () => {
    const { answers, path } = answerAll({ name: { text: "Riya" }, sex: { values: ["female"] }, age: { number: 30 } });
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
  const basics = { name: { text: "Riya" }, sex: { values: ["female"] }, age: { number: 30 } };

  it("country and state come on one card; state shows only for India", () => {
    const { answers, path } = answerAll(basics);
    const v = frontierView(kb, answers, path);
    expect(v.kind === "question" && v.question.key).toBe("country");
    const companions = v.kind === "question" ? v.question.companions : undefined;
    expect(companions?.map((c) => c.key)).toEqual(["state"]);
    expect(companions?.[0].onlyIf).toEqual({ key: "country", in: ["in"] });
  });

  it("saves a whole card at once and moves past it", () => {
    const { answers, path } = answerAll(basics);
    const r = applyAnswers(kb, answers, path, [
      { key: "country", input: { values: ["in"] } },
      { key: "state", input: { values: ["kerala"] } },
    ]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.answers.state).toEqual({ values: ["kerala"] });
    expect(r.path).toEqual(["name", "sex", "age", "country", "state"]);
    expect(r.state.view.kind === "question" && r.state.view.question.key).toBe("pregnancy");
  });

  it("rejects mixing questions from different cards", () => {
    const { answers, path } = answerAll(basics);
    const r = applyAnswers(kb, answers, path, [
      { key: "country", input: { values: ["in"] } },
      { key: "diet", input: { values: ["veg"] } },
    ]);
    expect(r).toMatchObject({ ok: false, status: 400 });
  });

  it("Back to a card's second question shows the whole card, pre-filled", () => {
    const { answers, path } = answerAll({ ...basics, country: { values: ["in"] }, state: { values: ["kerala"] } });
    const v = questionView(kb, answers, path, "state");
    expect(v?.kind === "question" && v.question.key).toBe("country");
    expect(v?.kind === "question" && v.question.companions?.[0]).toMatchObject({ key: "state", answer: { values: ["kerala"] } });
  });

  it("a health area's follow-up appears on the same card once the answer calls for it", () => {
    // Walk to the sleep card with neutral answers (someone who prioritised sleep).
    const script: Answers = { ...basics, country: { values: ["us"] }, pregnancy: { values: ["no"] }, height: { number: 160 }, weight: { number: 58 }, priorities: { values: ["sleep"] }, diet: { values: ["veg"] }, checkin: { values: ["sleep"] } };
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
