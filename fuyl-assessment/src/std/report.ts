/**
 * Steps 4–7 of the report pipeline (Report Generator v1):
 *
 *  - WriterOutput: the fixed fields the LLM fills (headline … s5 lines).
 *  - fallbackOutput(): the same fields from templates (filled by code).
 *  - checkOutput(): the 8 checker rules, field by field. A field that fails is
 *    replaced by its fallback; there is no second LLM call.
 *  - assemble(): code builds the final report from the facts (every number,
 *    name, evidence level and ingredient) plus the checked words, and inserts
 *    every required line, doctor note and the count line.
 */
import { z } from "zod";
import { BANNED, CONCERN, DISCOUNT, INGREDIENTS, LINES, SUPPLEMENTS, WORKBOOK, type AreaId, type Evidence } from "./rules";
import { dietViolation } from "./rules/diet";
import type { Facts, SupplementItem } from "./facts";
import type { Band, BmiBand } from "./score";

export const PROMPT_VERSION = 1;

const Str = z.string();
export const WriterOutputSchema = z.object({
  headline: Str,
  subline: Str,
  quick_win: Str,
  s1: z.object({ greeting: Str }),
  s2: z.object({ summary: Str, pillars: z.array(z.object({ pillar: Str, tap: Str })) }),
  s3: z.object({
    areas: z.array(
      z.object({
        area: Str,
        concerns: z.array(z.object({ concern_id: Str, why_line: Str, food: z.array(Str), lifestyle: z.array(Str) })),
      }),
    ),
  }),
  s4: z.object({
    areas: z.array(
      z.object({
        area: Str,
        items: z.array(z.object({ name: Str, evidence: Str, for_concerns: z.array(Str), note: Str })),
      }),
    ),
  }),
  s5: z.object({
    intro: Str,
    areas: z.array(
      z.object({
        area: Str,
        shared: z.object({ ingredients: z.array(Str), line: Str }),
        concerns: z.array(z.object({ concern_id: Str, ingredients: z.array(Str), line: Str })),
      }),
    ),
  }),
});
export type WriterOutput = z.infer<typeof WriterOutputSchema>;

/** Word limits (Report Generator v1, "What the LLM writes"). */
export const LIMITS = {
  headline: 8,
  subline: 18,
  quick_win: 12,
  greeting: 15,
  summary: 20,
  tap: 25,
  why: 18,
  whyCompact: 14,
  item: 8,
  note: 12,
  intro: 15,
  line: 15,
};

// ---------------------------------------------------------------------------
// Fallback templates (Report Generator v1, "Checker and fallback")

/** Fallback pillar tap: the answer that pulled the pillar down, as a plain sentence. */
const lc = (a: string) => a.charAt(0).toLowerCase() + a.slice(1);
const TAP_PHRASE: Record<string, (a: string) => string> = {
  N1: (a) => `You eat ${lc(a)} servings of fruit and vegetables a day.`,
  N2: (a) => (a === "None" ? "None of your main meals are protein-rich." : a === "1 meal" ? "Only 1 of your main meals is protein-rich." : `${a} of your main meals are protein-rich.`),
  N3: (a) => `You eat outside food or packaged snacks ${lc(a)}.`,
  N4: (a) => `You drink ${lc(a)} of water a day.`,
  SL1: (a) => `You usually sleep ${lc(a)} hours a night.`,
  SL2: (a) => `You wake up feeling rested ${lc(a)}.`,
  ST1: (a) => `In the last month, you felt overwhelmed ${lc(a)}.`,
  ST2: (a) => `You get time to switch off and relax ${lc(a)}.`,
  AC1: (a) => (a === "None" ? "You rarely exercise for 30 minutes or more." : `You exercise for 30 minutes or more on ${a} days a week.`),
  AC2: (a) => `Your typical day is ${lc(a)}.`,
  DG1: (a) => `In the last 2 weeks, you had bloating, acidity or irregular bowels ${lc(a)}.`,
  IM1: (a) => `You fell sick ${a} times in the last 12 months.`,
};

const FB = {
  headline: (f: Facts) => (f.user.firstName ? `${f.user.firstName}, here is your wellness snapshot` : "Here is your wellness snapshot"),
  subline: (f: Facts) => {
    const ps = f.scores.pillars;
    const high = ps.reduce((m, p) => (p.score > m.score ? p : m), ps[0]);
    const low = ps.reduce((m, p) => (p.score < m.score ? p : m), ps[0]);
    return high.score === low.score
      ? "Your six pillars are evenly balanced. Your plan below shows where to start."
      : `${high.name} is your strongest area. ${low.name} has the most room to grow.`;
  },
  quickWin: (f: Facts) => {
    const first = f.priorities.flatMap((p) => p.concerns).find((c) => !c.hidden && c.lifestyle.length);
    return first ? `${first.lifestyle[0]}.` : "Drink a glass of water as soon as you wake up.";
  },
  greeting: "Here is what your answers say, and where to start.",
  summary: (f: Facts) => `Your Wellness Score is ${f.scores.wellness}: ${f.scores.band}.`,
  tap: (p: Facts["scores"]["pillars"][number]) => {
    if (!p.pulledDown) return "Your answers here are on track. Keep doing what you are doing.";
    const said = TAP_PHRASE[p.pulledDown.qid]?.(p.pulledDown.answer) ?? `${p.pulledDown.question.replace(/[?.]$/, "")}: you answered ‘${p.pulledDown.answer}’.`;
    return `${said} This is where a small change lifts your score most.`;
  },
  why: "You picked this as one of your focus areas.",
  note: (s: SupplementItem) => {
    const base = s.concernNote && !s.note.toLowerCase().includes(s.concernNote.replace(/\.$/, "").toLowerCase()) ? `${s.concernNote} ${s.note}` : s.note;
    return s.alreadyTaking ? `${base} You already take this.` : base;
  },
  intro: "Here is how FUYL Complete+ lines up with your focus areas.",
  line: (n: number) => (n === 0 ? "Covered by the shared ingredients above." : `Contains ${n} ingredient${n === 1 ? "" : "s"} linked to this concern.`),
  shared: (areaShort: string) => `Included for both of your ${areaShort.toLowerCase()} concerns.`,
};

export function fallbackOutput(f: Facts): WriterOutput {
  return {
    headline: FB.headline(f),
    subline: FB.subline(f),
    quick_win: FB.quickWin(f),
    s1: { greeting: FB.greeting },
    s2: { summary: FB.summary(f), pillars: f.scores.pillars.map((p) => ({ pillar: p.name, tap: FB.tap(p) })) },
    s3: {
      areas: f.priorities.map((p) => ({
        area: p.name,
        concerns: p.concerns.map((c) => ({ concern_id: c.id, why_line: FB.why, food: c.food, lifestyle: c.lifestyle })),
      })),
    },
    s4: {
      areas: f.supplements.map((a) => ({
        area: a.name,
        items: [...a.shared, ...a.concerns.flatMap((c) => c.items)].map((s) => ({
          name: s.name,
          evidence: s.evidence,
          for_concerns: s.forConcerns,
          note: FB.note(s),
        })),
      })),
    },
    s5: {
      intro: FB.intro,
      areas: f.fuyl.map((a) => ({
        area: a.name,
        shared: { ingredients: a.shared, line: a.shared.length ? FB.shared(f.priorities.find((p) => p.area === a.area)?.short ?? a.name) : "" },
        concerns: a.concerns.map((c) => ({ concern_id: c.id, ingredients: c.ingredients, line: c.fixedLine ?? FB.line(c.ingredients.length) })),
      })),
    },
  };
}

// ---------------------------------------------------------------------------
// Checker (Safety and wording tab, rules 1–8)

export interface Failure {
  rule: number;
  field: string;
  text: string;
  reason: string;
}

export type CheckerResult = "passed" | "fallback_fields" | "all_fallback";

export const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** One pattern per banned phrase, all word forms ("cure" → cures, cured, curing). */
const BANNED_RE = BANNED.map((b) => ({
  phrase: b.phrase,
  re: new RegExp(`(^|[^a-z0-9])${esc(b.phrase.toLowerCase()).replace(/e?$/, (e) => `${e}(?:s|es|d|ed|ing|r|rs)?`)}(?![a-z0-9])`, "i"),
}));

export function bannedIn(text: string): string | null {
  for (const b of BANNED_RE) if (b.re.test(text)) return b.phrase;
  return null;
}

/** Rule 2: no number followed by a dose unit. */
export const DOSE_RE = /\d+(?:[.,]\d+)?\s*(?:mg|mcg|µg|ug|iu|g|gm|grams?)\b/i;

/** Supplement and ingredient names that aren't also everyday foods in the habits (rule 8). */
const PRODUCT_NAMES = (() => {
  const habitText = WORKBOOK.habits.map((h) => `${h.food} ${h.lifestyle}`.toLowerCase()).join(" ");
  const names = [...SUPPLEMENTS.map((s) => s.name), ...INGREDIENTS.map((i) => i.name)]
    .flatMap((n) => [n.replace(/\s*\(.*\)$/, ""), ...(n.match(/\(([^)]+)\)/)?.[1].split(/\s+or\s+/) ?? [])])
    .map((n) => n.replace(/®/g, "").trim().toLowerCase())
    .filter((n) => n.length > 3 && !habitText.includes(n));
  return [...new Set(names)];
})();
const namesProduct = (text: string) => {
  const t = text.replace(/®/g, "").toLowerCase();
  return PRODUCT_NAMES.find((n) => new RegExp(`(^|[^a-z])${esc(n)}([^a-z]|$)`).test(t)) ?? null;
};

const NUM_RE = /\d+(?:\.\d+)?/g;

export function checkOutput(f: Facts, llm: unknown): { output: WriterOutput; failures: Failure[]; result: CheckerResult } {
  const fb = fallbackOutput(f);
  const parsed = WriterOutputSchema.safeParse(llm);
  if (!parsed.success) {
    return { output: fb, failures: [{ rule: 3, field: "*", text: "", reason: "Output does not match the schema" }], result: "all_fallback" };
  }
  const out = parsed.data;
  const failures: Failure[] = [];
  const allowedNumbers = new Set(JSON.stringify(f).match(NUM_RE) ?? []);
  const hiddenNames = f.safety.pregnant;

  /** Rules 1, 2, 3, 6 and 8 on one LLM text; returns the text to show. */
  const text = (field: string, value: string | undefined, limit: number, fallback: string, opts: { noProducts?: boolean } = {}): string => {
    const v = (value ?? "").trim();
    const fail = (rule: number, reason: string) => {
      failures.push({ rule, field, text: v, reason });
      return fallback;
    };
    if (!v) return fail(3, "missing");
    if (words(v) > limit) return fail(3, `over ${limit} words`);
    const banned = bannedIn(v);
    if (banned) return fail(1, `banned: ${banned}`);
    if (DOSE_RE.test(v)) return fail(2, "dose or amount");
    const stray = (v.match(NUM_RE) ?? []).find((n) => !allowedNumbers.has(n));
    if (stray) return fail(6, `number not in the input: ${stray}`);
    if (opts.noProducts) {
      const name = namesProduct(v);
      if (name) return fail(8, `names a supplement or ingredient where none may show: ${name}`);
    }
    return v;
  };

  const res: WriterOutput = {
    headline: text("headline", out.headline, LIMITS.headline, fb.headline, { noProducts: hiddenNames }),
    subline: text("subline", out.subline, LIMITS.subline, fb.subline, { noProducts: hiddenNames }),
    quick_win: text("quick_win", out.quick_win, LIMITS.quick_win, fb.quick_win, { noProducts: true }),
    s1: { greeting: text("s1.greeting", out.s1.greeting, LIMITS.greeting, fb.s1.greeting, { noProducts: true }) },
    s2: {
      summary: text("s2.summary", out.s2.summary, LIMITS.summary, fb.s2.summary, { noProducts: true }),
      pillars: fb.s2.pillars.map((p) => {
        const got = out.s2.pillars.find((x) => x.pillar.toLowerCase() === p.pillar.toLowerCase() || (p.pillar === "Digestion" && /digest/i.test(x.pillar)));
        return { pillar: p.pillar, tap: text(`s2.pillars.${p.pillar}`, got?.tap, LIMITS.tap, p.tap, { noProducts: true }) };
      }),
    },
    s3: {
      areas: fb.s3.areas.map((fa) => {
        const pa = f.priorities.find((p) => p.name === fa.area)!;
        return {
          area: fa.area,
          concerns: fa.concerns.map((fc) => {
            const facts = pa.concerns.find((c) => c.id === fc.concern_id)!;
            const got = out.s3.areas.flatMap((a) => a.concerns).find((c) => c.concern_id === fc.concern_id);
            const why = text(`s3.${fc.concern_id}.why_line`, got?.why_line, f.compact ? LIMITS.whyCompact : LIMITS.why, fc.why_line, { noProducts: true });
            const list = (kind: "food" | "lifestyle", max: number) => {
              const items = (got?.[kind] ?? []).map((s) => s.trim().replace(/\.$/, "")).filter(Boolean).slice(0, max);
              const field = `s3.${fc.concern_id}.${kind}`;
              if (facts.hidden && facts.food.length + facts.lifestyle.length === 0) return [];
              if (!items.length) {
                failures.push({ rule: 3, field, text: "", reason: "missing" });
                return fc[kind];
              }
              for (const it of items) {
                const reason =
                  (words(it) > LIMITS.item && `over ${LIMITS.item} words`) ||
                  (bannedIn(it) && `banned: ${bannedIn(it)}`) ||
                  (DOSE_RE.test(it) && "dose or amount") ||
                  (kind === "food" && dietViolation(it, f.user.diet) && `not ${f.user.dietLabel.toLowerCase()}: ${dietViolation(it, f.user.diet)}`);
                if (reason) {
                  failures.push({ rule: kind === "food" && reason.startsWith("not ") ? 8 : 1, field, text: it, reason });
                  return fc[kind];
                }
              }
              return items;
            };
            return {
              concern_id: fc.concern_id,
              why_line: why,
              food: list("food", Math.max(fc.food.length, 1)),
              lifestyle: list("lifestyle", Math.max(fc.lifestyle.length, 1)),
            };
          }),
        };
      }),
    },
    s4: {
      areas: fb.s4.areas.map((fa) => {
        const got = out.s4.areas.find((a) => a.area.toLowerCase() === fa.area.toLowerCase());
        // Rule 4: only supplements linked to this area's concerns, with the table's evidence level.
        const stray = got?.items.find((it) => !fa.items.some((x) => sameName(x.name, it.name) && x.evidence.toLowerCase() === it.evidence.toLowerCase()));
        if (stray) {
          failures.push({ rule: 4, field: `s4.${fa.area}`, text: `${stray.name} (${stray.evidence})`, reason: "supplement or evidence not in the table for these concerns" });
          return fa;
        }
        return {
          area: fa.area,
          items: fa.items.map((x) => {
            const it = got?.items.find((g) => sameName(g.name, x.name));
            return { ...x, note: text(`s4.${fa.area}.${x.name}`, it?.note, LIMITS.note, x.note) };
          }),
        };
      }),
    },
    s5: {
      intro: text("s5.intro", out.s5.intro, LIMITS.intro, fb.s5.intro),
      areas: fb.s5.areas.map((fa) => {
        const facts = f.fuyl.find((a) => a.name === fa.area)!;
        const got = out.s5.areas.find((a) => a.area.toLowerCase() === fa.area.toLowerCase());
        const allowed = new Set([...facts.shared, ...facts.concerns.flatMap((c) => c.all)].map(norm));
        // Rule 5: only ingredients from the FUYL mapping for these concerns.
        const stray = [...(got?.shared.ingredients ?? []), ...(got?.concerns.flatMap((c) => c.ingredients) ?? [])].find((i) => !allowed.has(norm(i)));
        if (stray) {
          failures.push({ rule: 5, field: `s5.${fa.area}`, text: stray, reason: "ingredient not in the FUYL mapping for these concerns" });
          return fa;
        }
        return {
          area: fa.area,
          shared: {
            ingredients: fa.shared.ingredients,
            line: fa.shared.ingredients.length ? text(`s5.${fa.area}.shared`, got?.shared.line, LIMITS.line, fa.shared.line) : "",
          },
          concerns: fa.concerns.map((c) => {
            const fc = facts.concerns.find((x) => x.id === c.concern_id)!;
            // Code-filled lines (not targeted, the table's note) are never rewritten.
            if (fc.fixedLine || !c.ingredients.length) return c;
            const g = got?.concerns.find((x) => x.concern_id === c.concern_id);
            return { ...c, line: text(`s5.${c.concern_id}.line`, g?.line, LIMITS.line, c.line) };
          }),
        };
      }),
    },
  };
  return { output: res, failures, result: failures.length ? "fallback_fields" : "passed" };
}

const norm = (s: string) => s.replace(/®/g, "").trim().toLowerCase();
const sameName = (a: string, b: string) => norm(a) === norm(b) || norm(a).replace(/\s*\(.*\)$/, "") === norm(b).replace(/\s*\(.*\)$/, "");

// ---------------------------------------------------------------------------
// The final report (stored as built; the report page never rebuilds it)

export interface Report {
  version: { rules: number; prompt: number; model: string };
  createdAt: string;
  firstName: string;
  headline: string;
  subline: string;
  quickWin: string;
  s1: {
    greeting: string;
    wellness: number;
    band: Band;
    bmi: { value: number; band: BmiBand } | null;
    focus: { count: number; names: string };
    safety: { count: number; tap?: string };
  };
  s2: {
    summary: string;
    pillars: { id: string; name: string; score: number; band: Band; tap: string; creditNote?: string }[];
    bmi: { value: number; band: BmiBand; suggestion: string; note: string } | null;
    scoreNote: string;
  };
  s3: {
    areas: {
      area: AreaId;
      name: string;
      concerns: { id: string; name: string; why: string; food: string[]; lifestyle: string[]; worthChecking?: string; doctorNote?: string }[];
    }[];
  };
  s4:
    | { hidden: true; message: string }
    | {
        hidden: false;
        intro: string;
        reminder?: string;
        areas: {
          area: AreaId;
          name: string;
          shared: ReportSupplement[];
          concerns: { id: string; name: string; items: ReportSupplement[] }[];
        }[];
      };
  s5:
    | { hidden: true; message: string }
    | {
        hidden: false;
        intro: string;
        reminder?: string;
        areas: {
          area: AreaId;
          name: string;
          shared: { ingredients: string[]; line: string } | null;
          concerns: { id: string; name: string; ingredients: string[]; line: string }[];
        }[];
        count: number;
        countLine: string;
        footer: string;
        shopUrl: string;
      };
  extras: { somethingElse?: string };
  footer: string;
}

export interface ReportSupplement {
  name: string;
  evidence: Evidence;
  note: string;
  alreadyTaking: boolean;
}

export function assemble(f: Facts, o: WriterOutput, model: string, shopUrl = DISCOUNT.link): Report {
  const why = new Map(o.s3.areas.flatMap((a) => a.concerns).map((c) => [c.concern_id, c]));
  const notes = new Map(o.s4.areas.flatMap((a) => a.items.map((i) => [`${a.area}|${norm(i.name)}`, i.note] as const)));
  const s5 = new Map(o.s5.areas.map((a) => [a.area, a]));
  const pregnancy = { hidden: true as const, message: LINES.pregnancy };
  const reminder = f.safety.count ? { reminder: LINES.medicationReminder } : {};
  const supp = (area: string, s: SupplementItem): ReportSupplement => ({
    name: s.name,
    evidence: s.evidence,
    note: notes.get(`${area}|${norm(s.name)}`) ?? s.note,
    alreadyTaking: s.alreadyTaking,
  });

  return {
    version: { rules: f.rulesVersion, prompt: PROMPT_VERSION, model },
    createdAt: new Date().toISOString(),
    firstName: f.user.firstName,
    headline: o.headline,
    subline: o.subline,
    quickWin: o.quick_win,
    s1: {
      greeting: o.s1.greeting,
      wellness: f.scores.wellness,
      band: f.scores.band,
      bmi: f.bmi && { value: f.bmi.value, band: f.bmi.band },
      focus: { count: f.priorities.length, names: f.priorities.map((p) => p.short).join(", ") },
      safety: { count: f.safety.count, ...(f.safety.tap ? { tap: f.safety.tap } : {}) },
    },
    s2: {
      summary: o.s2.summary,
      pillars: f.scores.pillars.map((p) => ({
        id: p.id,
        name: p.name,
        score: p.score,
        band: p.band,
        tap: o.s2.pillars.find((x) => x.pillar === p.name)?.tap ?? FB.tap(p),
        ...(p.creditNote ? { creditNote: p.creditNote } : {}),
      })),
      bmi: f.bmi && { ...f.bmi, note: `Asian BMI ranges. ${LINES.bmiNote}` },
      scoreNote: LINES.scoreNote,
    },
    s3: {
      areas: f.priorities.map((p) => ({
        area: p.area,
        name: p.name,
        concerns: p.concerns.map((c) => {
          const w = why.get(c.id);
          return {
            id: c.id,
            name: c.name,
            why: w?.why_line ?? FB.why,
            food: w?.food ?? c.food,
            lifestyle: w?.lifestyle ?? c.lifestyle,
            ...(c.worthChecking ? { worthChecking: c.worthChecking } : {}),
            ...(c.doctorNote ? { doctorNote: c.doctorNote } : {}),
          };
        }),
      })),
    },
    s4: f.safety.pregnant
      ? pregnancy
      : {
          hidden: false,
          intro: LINES.s4Intro,
          ...reminder,
          areas: f.supplements.map((a) => ({
            area: a.area,
            name: a.name,
            shared: a.shared.map((s) => supp(a.name, s)),
            concerns: a.concerns.map((c) => ({ id: c.id, name: c.name, items: c.items.map((s) => supp(a.name, s)) })),
          })),
        },
    s5: f.safety.pregnant
      ? pregnancy
      : {
          hidden: false,
          intro: o.s5.intro,
          ...reminder,
          areas: f.fuyl.map((a) => {
            const w = s5.get(a.name);
            return {
              area: a.area,
              name: a.name,
              shared: a.shared.length ? { ingredients: a.shared, line: w?.shared.line || FB.shared(a.name) } : null,
              concerns: a.concerns.map((c) => ({
                id: c.id,
                name: c.name,
                ingredients: c.ingredients,
                line: c.fixedLine ?? w?.concerns.find((x) => x.concern_id === c.id)?.line ?? FB.line(c.ingredients.length),
              })),
            };
          }),
          count: f.fuylCount,
          countLine: f.countLine,
          footer: LINES.s5Footer,
          shopUrl,
        },
    extras: { ...(f.extras.somethingElse ? { somethingElse: f.extras.somethingElse } : {}) },
    footer: LINES.footer,
  };
}

/**
 * Rules 7 and 8 on the finished report: every required line that applies is
 * present word for word, and nothing shows where a safety rule hides it.
 * assemble() inserts these, so a failure here means a code bug; it is logged.
 */
export function verifyReport(f: Facts, r: Report): Failure[] {
  const out: Failure[] = [];
  const need = (cond: boolean, field: string, line: string, got: string | undefined) => {
    if (cond && got !== line) out.push({ rule: 7, field, text: got ?? "", reason: "required line missing" });
  };
  need(true, "footer", LINES.footer, r.footer);
  need(true, "s2.scoreNote", LINES.scoreNote, r.s2.scoreNote);
  if (r.s4.hidden) need(true, "s4", LINES.pregnancy, r.s4.message);
  else {
    need(true, "s4.intro", LINES.s4Intro, r.s4.intro);
    need(f.safety.count > 0, "s4.reminder", LINES.medicationReminder, r.s4.reminder);
  }
  if (r.s5.hidden) need(true, "s5", LINES.pregnancy, r.s5.message);
  else {
    need(true, "s5.footer", LINES.s5Footer, r.s5.footer);
    need(f.safety.count > 0, "s5.reminder", LINES.medicationReminder, r.s5.reminder);
  }
  if (f.safety.pregnant && (!r.s4.hidden || !r.s5.hidden)) out.push({ rule: 8, field: "s4/s5", text: "", reason: "shown to a pregnant user" });
  const hidden = new Set(f.priorities.flatMap((p) => p.concerns.filter((c) => c.hidden).map((c) => c.id)));
  const leaked = [
    ...(r.s4.hidden ? [] : r.s4.areas.flatMap((a) => a.concerns.map((c) => c.id))),
    ...(r.s5.hidden ? [] : r.s5.areas.flatMap((a) => a.concerns.map((c) => c.id))),
  ].find((id) => hidden.has(id));
  if (leaked) out.push({ rule: 8, field: leaked, text: "", reason: "doctor-first concern in section 4 or 5" });
  for (const p of f.priorities) for (const c of p.concerns) if (CONCERN[c.id].doctorFirst && !r.s3.areas.some((a) => a.concerns.some((x) => x.id === c.id && x.doctorNote)))
    out.push({ rule: 8, field: c.id, text: "", reason: "doctor note missing" });
  return out;
}
