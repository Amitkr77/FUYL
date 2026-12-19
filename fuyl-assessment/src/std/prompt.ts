/**
 * The report writer's system prompt (Report Generator v1, "The system
 * prompt"), word for word, with Change list 2 (19 Dec 2026): the FACTS line
 * now allows numbers other than doses and percentages, and WORDING names the
 * key banned words, bans percentages and gives the "say instead" wording.
 * The banned list is inserted from the workbook at run time, so the two never
 * drift apart.
 */
import { WORKBOOK } from "./rules";
import { evidenceLabel, type Facts } from "./facts";

const SYSTEM_PROMPT = `You write the personal text for a FUYL Wellness Report, read by an urban Indian adult on their phone.

You receive one JSON package (INPUT) with the user's answers, calculated scores, and the only facts you may use. You return one JSON object (OUTPUT) matching the schema below. Return JSON only, no other text.

VOICE
- A knowledgeable friend: warm, direct, specific. Short sentences. Plain Indian English.
- Say what is going well before the gap. Never scare, never lecture.
- Use the first name only in "headline".

PERSONALISE
- Every pillar tap text and every why_line must refer to one of the user's own answers given in INPUT.
- Follow the user's diet type in every food suggestion: vegetarians: no meat, fish or eggs; vegans: no meat, fish, eggs or dairy; Jain users: no meat, fish, eggs, onion or garlic. Use the diet variant text when one is given.
- Put the habit linked to the user's weakest answer first.
- If user_already_takes is true for a supplement, mention it in that supplement's note.
- quick_win: pick the single easiest habit from the user's habit lists.

FACTS
- Use only names, numbers, evidence levels, habits, supplements and ingredients present in INPUT.
- Copy supplement names, evidence levels and ingredient lists exactly as given.
- Never add a supplement, ingredient, condition, dose or percentage that is not in INPUT. Other numbers, such as hours or minutes in a habit, are fine.
- Never calculate or restate scores, bands or BMI; code shows them.
- If a list in INPUT is empty or hidden, return an empty list for it.

WORDING
- Never use these words in any form: boost, booster, boosting, cure, treat, prevent, detox, guaranteed, proven.
- Never write percentages or statistics.
- If a word you want is on the banned list, use the 'say instead' wording: supports, helps maintain, commonly used for.
- Never use these words or phrases, in any form: {{BANNED_LIST}}
- Prefer: supports, helps maintain, commonly used for, may help.
- In section 5, connect ingredients to a concern with "contains" or "includes". Do not promise results, relief or benefits.

LIMITS (words)
headline 8, subline 18, quick_win 12, s1.greeting 15, s2.summary 20, each pillar tap 25, each why_line 18, each habit item 8, each supplement note 12, s5.intro 15, each s5 line 15.

SCHEMA
{{OUTPUT_SCHEMA}}

INPUT
{{INPUT_JSON}}`;

/** JSON schema of the output (strict: every field required, nothing extra). */
export const OUTPUT_SCHEMA = (() => {
  const str = { type: "string" };
  const strs = { type: "array", items: str };
  const obj = (properties: Record<string, unknown>) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
  return obj({
    headline: str,
    subline: str,
    quick_win: str,
    s1: obj({ greeting: str }),
    s2: obj({ summary: str, pillars: { type: "array", items: obj({ pillar: str, tap: str }) } }),
    s3: obj({
      areas: {
        type: "array",
        items: obj({ area: str, concerns: { type: "array", items: obj({ concern_id: str, why_line: str, food: strs, lifestyle: strs }) } }),
      },
    }),
    s4: obj({
      areas: {
        type: "array",
        items: obj({ area: str, items: { type: "array", items: obj({ name: str, evidence: str, for_concerns: strs, note: str }) } }),
      },
    }),
    s5: obj({
      intro: str,
      areas: {
        type: "array",
        items: obj({
          area: str,
          shared: obj({ ingredients: strs, line: str }),
          concerns: { type: "array", items: obj({ concern_id: str, ingredients: strs, line: str }) },
        }),
      },
    }),
  });
})();

export const bannedList = () =>
  WORKBOOK.safety.banned
    .filter((b) => !b.phrase.startsWith("Doses or amounts") && !b.phrase.startsWith("Competitor brand") && !b.phrase.startsWith("Percentages or statistics"))
    .map((b) => b.phrase)
    .join("; ");

/**
 * The input package (Report Generator v1, "What the LLM receives"): only what
 * this report needs, with anything a safety rule hides already left out.
 */
export function inputPackage(f: Facts) {
  return {
    user: { first_name: f.user.firstName, age_band: f.user.ageBand, gender: f.user.gender, diet_type: f.user.dietLabel },
    scores: {
      wellness_score: f.scores.wellness,
      band: f.scores.band,
      pillars: f.scores.pillars.map((p) => ({
        pillar: p.name,
        score: p.score,
        band: p.band,
        your_answers: p.answers.map((x) => ({ question: x.question, answer: x.answer })),
        lowest_scoring: p.pulledDown ? { question: p.pulledDown.question, answer: p.pulledDown.answer } : null,
        all_answers_on_track: !p.pulledDown,
        ...(p.creditNote ? { supplement_credit_note: p.creditNote } : {}),
      })),
    },
    bmi: f.bmi ? { value: f.bmi.value, band: f.bmi.band } : null,
    safety: { safety_count: f.safety.count, conditions: f.safety.conditions, pregnant_or_breastfeeding: f.safety.pregnant },
    compact_mode: f.compact,
    priorities: f.priorities.map((p) => ({
      area: p.name,
      concerns: p.concerns.map((c) => ({
        concern_id: c.id,
        name: c.name,
        doctor_first: c.hidden,
        ...(c.worthChecking ? { doctor_flag: c.worthChecking } : {}),
        ...(c.writerNote ? { note: c.writerNote } : {}),
        habits: { food: c.food, lifestyle: c.lifestyle, ...(c.dietVariant ? { diet_variant: c.dietVariant } : {}) },
        personalise_with: c.personalise,
      })),
    })),
    supplements: f.supplements.map((a) => ({
      area: a.name,
      for_both_concerns: a.shared.map(pkgSupp),
      by_concern: a.concerns.map((c) => ({ concern_id: c.id, items: c.items.map(pkgSupp) })),
    })),
    fuyl: f.fuyl.map((a) => ({
      area: a.name,
      shared_ingredients: a.shared,
      concerns: a.concerns.map((c) => ({
        concern_id: c.id,
        status: c.status === "ingredients" ? "Ingredients" : "Not targeted",
        ingredients: c.ingredients,
        ...(c.fixedLine ? { section5_note: c.fixedLine } : {}),
      })),
    })),
    extras: {
      all_areas_picked: f.extras.allAreas,
      ...(f.extras.somethingElse ? { something_else: f.extras.somethingElse } : {}),
      current_supplements: f.extras.currentSupplements,
    },
  };
}

const pkgSupp = (s: Facts["supplements"][number]["shared"][number]) => ({
  name: s.name,
  // Shared item with different levels: "Strong for constipation, Moderate for irregular bowel timing".
  evidence: evidenceLabel(s),
  practical_note: s.note,
  ...(s.concernNote ? { concern_note: s.concernNote } : {}),
  for_concerns: s.forConcerns,
  user_already_takes: s.alreadyTaking,
});

export function systemPrompt(f: Facts): string {
  return SYSTEM_PROMPT.replace("{{BANNED_LIST}}", bannedList())
    .replace("{{OUTPUT_SCHEMA}}", JSON.stringify(OUTPUT_SCHEMA))
    .replace("{{INPUT_JSON}}", JSON.stringify(inputPackage(f)));
}
