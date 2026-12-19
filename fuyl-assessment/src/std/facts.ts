/**
 * Step 3 of the report pipeline: code picks every fact.
 *
 * From the answers and the workbook rows for the user's concerns only, this
 * builds the facts the report is made of: scores, BMI, safety, habits per
 * concern (diet applied), supplements and FUYL ingredients per area with
 * shared items merged, and what safety rules hide. The LLM later only writes
 * words around these facts (see writer.ts); it never adds or changes one.
 */
import { AREA, CONCERN, LINES, concernLabel, type AreaId, type Diet, type Evidence } from "./rules";
import { DOCTOR_FIRST_NOTES, FLAG_LINES, LOW_BMI_WEIGHT_NOTE, countLine } from "./rules/copy";
import { foodFor } from "./rules/diet";
import { CONDITIONS, CURRENT_SUPPLEMENTS, DIETS, AGE_OPTIONS, QUESTION } from "./questions";
import { answerLabel, dietOf, priorities, pickedAreas, type Answers } from "./flow";
import { computeBmi, computeScores, type Bmi, type Scores } from "./score";

export const EVIDENCE_RANK: Record<Evidence, number> = { Strong: 0, Moderate: 1, Limited: 2 };

export interface ConcernFacts {
  id: string;
  name: string;
  area: AreaId;
  /** Doctor-first (R15) or weight loss with a low BMI (R14): section 3 note only, nothing in 4 or 5. */
  hidden: boolean;
  doctorNote?: string;
  /** "Worth checking:" line (Concerns tab, column F). */
  worthChecking?: string;
  /** Internal note for the writer (never shown as is). */
  writerNote?: string;
  /** Diet already applied; trimmed to the mode's limits. */
  food: string[];
  lifestyle: string[];
  /** The workbook's diet-variant text, for the writer. */
  dietVariant?: string;
  /** The user's answers to the concern's "personalise with" questions. */
  personalise: { question: string; answer: string }[];
}

export interface SupplementItem {
  id: string;
  name: string;
  /** The level shown; for a shared item with different levels, the strongest (used for ordering). */
  evidence: Evidence;
  /** Shared item whose evidence differs by concern: each concern's level, strongest first. */
  byConcern?: { id: string; name: string; evidence: Evidence }[];
  note: string;
  concernNote?: string;
  forConcerns: string[];
  alreadyTaking: boolean;
}

/** "Constipation (hard or infrequent stools)" → "constipation", for "Strong for constipation". */
export const shortConcern = (name: string) => {
  const n = name.replace(/\s*\(.*\)\s*$/, "").trim();
  return /^[A-Z][a-z]/.test(n) ? n.charAt(0).toLowerCase() + n.slice(1) : n;
};

/** "Strong" or, when levels differ by concern, "Strong for constipation, Moderate for irregular bowel timing". */
export const evidenceLabel = (s: Pick<SupplementItem, "evidence" | "byConcern">) =>
  s.byConcern ? s.byConcern.map((c) => `${c.evidence} for ${shortConcern(c.name)}`).join(", ") : s.evidence;

export interface AreaSupplements {
  area: AreaId;
  name: string;
  /** Linked to both concerns in this area (merged by supplement; levels may differ, see byConcern). */
  shared: SupplementItem[];
  concerns: { id: string; name: string; items: SupplementItem[] }[];
}

export interface AreaFuyl {
  area: AreaId;
  name: string;
  shared: string[];
  concerns: {
    id: string;
    name: string;
    status: "ingredients" | "not_targeted";
    ingredients: string[];
    /** Code-filled line: the not-targeted line or the workbook's section 5 note. */
    fixedLine?: string;
    /** Every ingredient for this concern, including shared ones (for the checker). */
    all: string[];
  }[];
}

export interface Facts {
  rulesVersion: number;
  user: { firstName: string; ageBand: string; gender: string; diet: Diet; dietLabel: string };
  scores: Scores;
  bmi: Bmi | null;
  safety: { count: number; conditions: string[]; pregnant: boolean; tap?: string };
  /** 5 or 6 concerns: shorter lists (Report Generator, compact mode). */
  compact: boolean;
  priorities: { area: AreaId; name: string; short: string; concerns: ConcernFacts[] }[];
  /** Empty when pregnant (R6). */
  supplements: AreaSupplements[];
  fuyl: AreaFuyl[];
  /** Distinct FUYL ingredients shown in section 5 (the count line). */
  fuylCount: number;
  countLine: string;
  extras: { allAreas: string[]; somethingElse?: string; currentSupplements: string[] };
}

const LIMITS = {
  normal: { food: 3, lifestyle: 2, supplements: 3, ingredients: 6 },
  compact: { food: 2, lifestyle: 2, supplements: 2, ingredients: 4 },
};

/** R11: concerns for "Filling nutrient gaps", derived from answers (at most 2, in this order; none → NUT-05). */
export function nutrientGapConcerns(a: Answers): string[] {
  const out: string[] = [];
  if (["veg", "egg", "vegan", "jain"].includes(a.P4 ?? "")) out.push("NUT-01");
  if (["0", "1"].includes(a.A?.N1 ?? "")) out.push("NUT-02");
  if (a.A?.NG1 === "low") out.push("NUT-03");
  if (["some", "most"].includes(a.A?.NG2 ?? "")) out.push("NUT-04");
  return out.length ? out.slice(0, 2) : ["NUT-05"];
}

export const concernsFor = (a: Answers, area: AreaId): string[] => (area === "NUT" ? nutrientGapConcerns(a) : (a.F?.[area] ?? []));

const byEvidence = <T extends { evidence: Evidence }>(list: T[]) =>
  list.map((x, i) => ({ x, i })).sort((p, q) => EVIDENCE_RANK[p.x.evidence] - EVIDENCE_RANK[q.x.evidence] || p.i - q.i).map((p) => p.x);

function personalise(a: Answers, qids: string[], bmi: Bmi | null): { question: string; answer: string }[] {
  return qids.flatMap((qid) => {
    if (qid === "BMI") return bmi ? [{ question: "BMI", answer: `${bmi.value} (${bmi.band})` }] : [];
    if (qid === "P4") return [{ question: "Diet", answer: DIETS.find((d) => d.id === a.P4)?.label ?? "" }];
    const answer = answerLabel(a, qid);
    return answer && QUESTION[qid] ? [{ question: QUESTION[qid].text, answer }] : [];
  });
}

export function firstNameOf(name: string): string {
  const first = name.trim().split(/\s+/)[0] ?? "";
  return first ? first[0].toUpperCase() + first.slice(1) : "";
}

export function buildFacts(a: Answers, contact: { name: string }): Facts {
  const diet = dietOf(a);
  const scores = computeScores(a);
  const bmi = computeBmi(a);
  const pregnant = a.S2 === "pregnant" || a.S2 === "breastfeeding";

  const conditionIds = (a.S1?.ids ?? []).filter((id) => id !== "none");
  const conditions = conditionIds.map((id) => (id === "other" ? (a.S1?.other?.trim() ?? "") : (CONDITIONS.find((c) => c.id === id)?.label ?? id))).filter(Boolean);
  const safety = {
    count: conditionIds.length,
    conditions,
    pregnant,
    ...(conditionIds.length ? { tap: LINES.safetyTap.replace("[condition/medication]", listJoin(conditions.map((c) => c.toLowerCase()))) } : {}),
  };

  const areas = priorities(a);
  const concernCount = areas.reduce((n, area) => n + concernsFor(a, area).length, 0);
  const compact = concernCount >= 5;
  const L = compact ? LIMITS.compact : LIMITS.normal;
  const taking = new Set((a.SU1?.ids ?? []).flatMap((id) => CURRENT_SUPPLEMENTS.find((s) => s.id === id)?.sup ?? []));

  const prioritiesOut = areas.map((area) => ({
    area,
    name: AREA[area].name,
    short: AREA[area].short,
    concerns: concernsFor(a, area).map((id): ConcernFacts => {
      const c = CONCERN[id];
      const lowBmiWeightLoss = id === "WGT-01" && !!bmi && bmi.value < 18.5; // R14
      const hidden = c.doctorFirst || lowBmiWeightLoss;
      return {
        id,
        name: concernLabel(id),
        area,
        hidden,
        ...(c.doctorFirst ? { doctorNote: DOCTOR_FIRST_NOTES[id] } : lowBmiWeightLoss ? { doctorNote: LOW_BMI_WEIGHT_NOTE } : {}),
        ...(FLAG_LINES[id] && !hidden ? { worthChecking: FLAG_LINES[id] } : {}),
        ...(c.reportNote ? { writerNote: writerNote(c.reportNote) } : {}),
        food: lowBmiWeightLoss ? [] : foodFor(id, c.habits.food, diet).slice(0, L.food),
        lifestyle: lowBmiWeightLoss ? [] : c.habits.lifestyle.slice(0, L.lifestyle),
        ...(c.habits.dietVariants ? { dietVariant: c.habits.dietVariants } : {}),
        personalise: personalise(a, c.habits.personaliseWith, bmi),
      };
    }),
  }));

  const visible = (p: (typeof prioritiesOut)[number]) => p.concerns.filter((c) => !c.hidden && CONCERN[c.id].fuyl.status !== "free_text");

  // Section 4: per area, supplements linked to both concerns once under "For both" (merged by
  // supplement; when the evidence differs, each concern's level is kept), then each concern's own.
  const supplements: AreaSupplements[] = pregnant
    ? []
    : prioritiesOut.flatMap((p) => {
        const cs = visible(p);
        if (!cs.length) return [];
        const item = (concernId: string, l: (typeof CONCERN)[string]["supplements"][number]): SupplementItem => ({
          id: l.id,
          name: l.name,
          evidence: l.evidence,
          note: l.note,
          ...(l.concernNote ? { concernNote: l.concernNote } : {}),
          forConcerns: [concernId],
          alreadyTaking: taking.has(l.id),
        });
        let shared: SupplementItem[] = [];
        if (cs.length === 2) {
          const [x, y] = cs.map((c) => CONCERN[c.id].supplements);
          shared = byEvidence(
            x.flatMap((l): SupplementItem[] => {
              const m = y.find((k) => k.id === l.id);
              if (!m) return [];
              const base = { ...item(cs[0].id, l), forConcerns: [cs[0].id, cs[1].id] };
              if (!base.concernNote && m.concernNote) base.concernNote = m.concernNote;
              if (m.evidence === l.evidence) return [base];
              return [
                {
                  ...base,
                  evidence: EVIDENCE_RANK[l.evidence] <= EVIDENCE_RANK[m.evidence] ? l.evidence : m.evidence,
                  // Strongest level first: "Strong for constipation, Moderate for irregular bowel timing".
                  byConcern: byEvidence([
                    { id: cs[0].id, name: cs[0].name, evidence: l.evidence },
                    { id: cs[1].id, name: cs[1].name, evidence: m.evidence },
                  ]),
                },
              ];
            }),
          );
        }
        const sharedIds = new Set(shared.map((s) => s.id));
        return [
          {
            area: p.area,
            name: p.name,
            shared,
            concerns: cs.map((c) => ({
              id: c.id,
              name: c.name,
              items: byEvidence(CONCERN[c.id].supplements.filter((l) => !sharedIds.has(l.id)).map((l) => item(c.id, l))).slice(0, L.supplements),
            })),
          },
        ];
      });

  // Section 5: FUYL Complete+ ingredients per concern, shared ones once per area.
  const fuyl: AreaFuyl[] = pregnant
    ? []
    : prioritiesOut.flatMap((p) => {
        const cs = visible(p);
        if (!cs.length) return [];
        const lists = cs.map((c) => {
          const f = CONCERN[c.id].fuyl;
          return f.status === "ingredients" ? f.ingredients : [];
        });
        const shared = cs.length === 2 ? lists[0].filter((i) => lists[1].includes(i)) : [];
        return [
          {
            area: p.area,
            name: p.name,
            shared,
            concerns: cs.map((c, k) => {
              const f = CONCERN[c.id].fuyl;
              if (f.status !== "ingredients") return { id: c.id, name: c.name, status: "not_targeted" as const, ingredients: [], fixedLine: LINES.notTargeted, all: [] };
              return {
                id: c.id,
                name: c.name,
                status: "ingredients" as const,
                ingredients: lists[k].filter((i) => !shared.includes(i)).slice(0, L.ingredients),
                ...(f.note ? { fixedLine: f.note } : {}),
                all: lists[k],
              };
            }),
          },
        ];
      });
  const shown = new Set(fuyl.flatMap((x) => [...x.shared, ...x.concerns.flatMap((c) => c.ingredients)]));

  const allAreas = pickedAreas(a).map((id) => AREA[id].name);
  return {
    rulesVersion: 1,
    user: {
      firstName: firstNameOf(contact.name),
      ageBand: AGE_OPTIONS.find((o) => o.id === a.P1)?.label ?? "",
      gender: a.P2 === "male" ? "Male" : a.P2 === "female" ? "Female" : "Prefer not to say",
      diet,
      dietLabel: DIETS.find((d) => d.id === diet)?.label ?? "",
    },
    scores,
    bmi,
    safety,
    compact,
    priorities: prioritiesOut,
    supplements,
    fuyl,
    fuylCount: shown.size,
    countLine: countLine(shown.size),
    extras: {
      allAreas,
      ...(a.PR1?.ids.includes("OTH") && a.PR1.other ? { somethingElse: a.PR1.other } : {}),
      currentSupplements: (a.SU1?.ids ?? [])
        .filter((id) => id !== "none")
        .map((id) => (id === "other" ? (a.SU1?.other ?? "") : (CURRENT_SUPPLEMENTS.find((s) => s.id === id)?.label ?? id)))
        .filter(Boolean),
    },
  };
}

/** Writer notes without dose talk ("300–600 mg a day; dose check needed"): the report never mentions doses. */
function writerNote(note: string): string | undefined {
  const kept = note
    .split(/\.\s+/)
    .map((s) => s.replace(/\.$/, ""))
    .filter((s) => s && !/dose check|\d\s*(mg|mcg|iu|g)\b/i.test(s))
    .map((s) => `${s}.`)
    .join(" ")
    .trim();
  return kept || undefined;
}

export function listJoin(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}
