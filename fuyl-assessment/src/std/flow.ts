/**
 * Screens and branching (workbook, Branching tab R1–R19).
 *
 * Answers live in the browser until the contact form, so the screen list is a
 * pure function of the answers: the client and the server compute the same
 * list, and the server re-checks it before building a report.
 */
import { z } from "zod";
import { AREA, AREAS, CONCERN, PILLAR_OVERLAP, type AreaId, type Diet } from "./rules";
import { QUESTION, followUp, type Question } from "./questions";

const Multi = z.object({ ids: z.array(z.string().max(20)).max(20), other: z.string().trim().max(200).optional() });

export const AnswersSchema = z
  .object({
    P1: z.string().max(10).optional(),
    P2: z.enum(["male", "female", "na"]).optional(),
    P3: z.union([z.object({ heightCm: z.number().min(90).max(250), weightKg: z.number().min(25).max(300) }), z.object({ skip: z.literal(true) })]).optional(),
    P4: z.enum(["veg", "egg", "nonveg", "vegan", "jain"]).optional(),
    S1: Multi.optional(),
    S2: z.enum(["pregnant", "breastfeeding", "no"]).optional(),
    PR1: Multi.optional(),
    /** In the order they were picked. */
    PR2: z.array(z.string().max(4)).max(3).optional(),
    /** Concern follow-ups by area (F-xxx), in pick order. */
    F: z.record(z.string().max(4), z.array(z.string().max(8)).max(2)).optional(),
    /** Single-choice answers by question id (NG1, NG2, N1–IM1): the option id. */
    A: z.record(z.string().max(4), z.string().max(10)).optional(),
    SU1: Multi.optional(),
  })
  .strict();

export type Answers = z.infer<typeof AnswersSchema>;

export type ScreenId = string;

export interface Screen {
  id: ScreenId;
  /** Section label for the progress bar. */
  stage: "About you" | "Safety" | "Your priorities" | "Your habits" | "Supplements";
  questions: Question[];
  /** F-xxx screens: the area being asked about. */
  area?: AreaId;
}

export const PAIRS: string[][] = [
  ["N1", "N2"],
  ["N3", "N4"],
  ["SL1", "SL2"],
  ["ST1", "ST2"],
  ["AC1", "AC2"],
  ["DG1"],
  ["IM1"],
];

export const isUnder18 = (a: Answers) => a.P1 === "u18";

/** R5: pregnancy question for women and "prefer not to say", aged 18–54. */
export const asksPregnancy = (a: Answers) =>
  (a.P2 === "female" || a.P2 === "na") && ["18-24", "25-34", "35-44", "45-54"].includes(a.P1 ?? "");

/** R2–R4: the areas offered in PR1 for this gender. */
export const offeredAreas = (a: Answers) => AREAS.filter((x) => !x.gender || x.gender === a.P2);

/** Listed areas picked in PR1 (valid for this gender, without "Something else"), in pick order. */
export function pickedAreas(a: Answers): AreaId[] {
  const offered = new Set(offeredAreas(a).map((x) => x.id));
  return (a.PR1?.ids ?? []).filter((id): id is AreaId => id !== "OTH" && offered.has(id as AreaId));
}

/** R9: more than 3 listed areas → PR2 (pick up to 3); otherwise all of them are immediate. */
export const asksPR2 = (a: Answers) => pickedAreas(a).length > 3;

/** Immediate priorities, in the order picked (R9, R10). */
export function priorities(a: Answers): AreaId[] {
  const picked = pickedAreas(a);
  if (picked.length <= 3) return picked;
  const set = new Set(picked);
  return (a.PR2 ?? []).filter((id): id is AreaId => set.has(id as AreaId)).slice(0, 3);
}

/** Pillar questions already asked on a follow-up screen (R12). */
export function movedPillarQuestions(a: Answers): Set<string> {
  return new Set(priorities(a).flatMap((id) => PILLAR_OVERLAP[id] ?? []));
}

/** R17: Profile > Safety > Priorities > Follow-ups > Pillars > Supplements. Contact comes after. */
export function screens(a: Answers): Screen[] {
  const q = (id: string) => QUESTION[id];
  const out: Screen[] = [{ id: "P1", stage: "About you", questions: [q("P1")] }];
  if (isUnder18(a)) return out; // R1
  out.push(
    { id: "P2", stage: "About you", questions: [q("P2")] },
    { id: "P3", stage: "About you", questions: [q("P3")] },
    { id: "P4", stage: "About you", questions: [q("P4")] },
    { id: "S1", stage: "Safety", questions: [q("S1")] },
  );
  if (asksPregnancy(a)) out.push({ id: "S2", stage: "Safety", questions: [q("S2")] });

  const pr1 = q("PR1");
  const offered = new Set<string>([...offeredAreas(a).map((x) => x.id)]);
  out.push({ id: "PR1", stage: "Your priorities", questions: [{ ...pr1, options: pr1.options.filter((o) => offered.has(o.id)) }] });
  if (asksPR2(a)) {
    out.push({
      id: "PR2",
      stage: "Your priorities",
      questions: [{ ...q("PR2"), options: pickedAreas(a).map((id) => ({ id, label: AREA[id].name })) }],
    });
  }
  for (const area of priorities(a)) {
    if (area === "NUT") {
      out.push({ id: "F-NUT", stage: "Your priorities", area, questions: [q("NG1"), q("NG2")] }); // R11
      continue;
    }
    out.push({ id: `F-${area}`, stage: "Your priorities", area, questions: [followUp(area), ...(PILLAR_OVERLAP[area] ?? []).map(q)] });
  }

  const moved = movedPillarQuestions(a);
  for (const pair of PAIRS) {
    const left = pair.filter((id) => !moved.has(id));
    if (left.length) out.push({ id: left.join("+"), stage: "Your habits", questions: left.map(q) });
  }
  out.push({ id: "SU1", stage: "Supplements", questions: [q("SU1")] });
  return out;
}

/** Why this screen can't be left yet, or null when it is complete. */
export function screenProblem(s: Screen, a: Answers): string | null {
  for (const question of s.questions) {
    const p = questionProblem(question, a);
    if (p) return p;
  }
  return null;
}

function multiProblem(m: { ids: string[]; other?: string } | undefined, question: Question): string | null {
  const ids = m?.ids ?? [];
  if (!ids.length) return "Please pick at least one.";
  const valid = new Set(question.options.map((o) => o.id));
  if (ids.some((id) => !valid.has(id))) return "Please pick from the list.";
  const exclusive = question.options.find((o) => o.exclusive);
  if (exclusive && ids.includes(exclusive.id) && ids.length > 1) return `"${exclusive.label}" can't be combined with other answers.`;
  const typed = question.options.find((o) => o.text);
  if (typed && ids.includes(typed.id) && !m?.other?.trim()) return "Please type your answer, or untick it.";
  return null;
}

export function questionProblem(question: Question, a: Answers): string | null {
  switch (question.id) {
    case "P1":
    case "P2":
    case "P4":
    case "S2":
      return question.options.some((o) => o.id === a[question.id as "P1"]) ? null : "Please pick an answer.";
    case "P3":
      return a.P3 ? null : "Please enter your height and weight, or choose prefer not to say.";
    case "S1":
    case "SU1":
      return multiProblem(a[question.id], question);
    case "PR1": {
      const p = multiProblem(a.PR1, question);
      if (p) return p;
      return pickedAreas(a).length ? null : "Please pick at least one area from the list."; // R16
    }
    case "PR2": {
      const ids = a.PR2 ?? [];
      if (!ids.length) return "Please pick up to 3.";
      if (ids.length > 3) return "Please pick no more than 3.";
      const valid = new Set(pickedAreas(a));
      return ids.every((id) => valid.has(id as AreaId)) ? null : "Please pick from the areas you chose.";
    }
  }
  if (question.id.startsWith("F-")) {
    const area = question.id.slice(2);
    const ids = a.F?.[area] ?? [];
    if (!ids.length) return "Please pick at least one.";
    if (ids.length > 2) return "Please pick no more than 2.";
    return ids.every((id) => CONCERN[id]?.area === area) ? null : "Please pick from the list.";
  }
  const v = a.A?.[question.id];
  return question.options.some((o) => o.id === v) ? null : "Please pick an answer.";
}

/** True when every screen is answered (or the quiz ended at R1). */
export const isComplete = (a: Answers) => screens(a).every((s) => !screenProblem(s, a));

/**
 * Keep only answers that belong to the final path (an answer left over from a
 * branch the person backed out of is dropped), so the record matches what they saw.
 */
export function prune(a: Answers): Answers {
  if (isUnder18(a)) return { P1: a.P1 };
  const list = screens(a);
  const qids = new Set(list.flatMap((s) => s.questions.map((q) => q.id)));
  const areas = new Set<string>(priorities(a).filter((x) => x !== "NUT"));
  const out: Answers = {
    P1: a.P1,
    P2: a.P2,
    P3: a.P3,
    P4: a.P4,
    S1: a.S1,
    ...(qids.has("S2") ? { S2: a.S2 } : {}),
    PR1: a.PR1 && { ids: a.PR1.ids, ...(a.PR1.ids.includes("OTH") && a.PR1.other ? { other: a.PR1.other } : {}) },
    ...(qids.has("PR2") ? { PR2: a.PR2 } : {}),
    F: Object.fromEntries(Object.entries(a.F ?? {}).filter(([k]) => areas.has(k))),
    A: Object.fromEntries(Object.entries(a.A ?? {}).filter(([k]) => qids.has(k))),
    SU1: a.SU1,
  };
  return out;
}

export const dietOf = (a: Answers): Diet => a.P4 ?? "veg";

/** Text of the chosen option for a single-choice question ("1–2 litres"). */
export function answerLabel(a: Answers, qid: string): string | undefined {
  const question = QUESTION[qid];
  if (!question) return undefined;
  const v = qid === "P1" || qid === "P2" || qid === "P4" || qid === "S2" ? a[qid] : a.A?.[qid];
  return question.options.find((o) => o.id === v)?.label;
}
