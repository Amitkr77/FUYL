/**
 * Rules data for the standard assessment.
 *
 * Almost everything here comes from the client's workbook ("FUYL Priority Areas
 * and Concerns v1"), imported into workbook.json by scripts/import-workbook.py:
 * concerns, habits, supplements and evidence levels, the FUYL mapping, required
 * lines and banned words. Code never invents these; it only selects and merges.
 *
 * The few things the workbook keeps as notes (doctor flags, diet variants) are
 * turned into fixed, user-facing text in ./copy.ts and ./diet.ts.
 *
 * RULES_VERSION goes up with every workbook import or scoring change; each
 * report stores the version that built it.
 */
import raw from "./workbook.json";

export const RULES_VERSION = 2;

export type AreaId =
  | "ENE" | "GUT" | "IMM" | "STR" | "SLP" | "FOC" | "SKN" | "FIT" | "AGE"
  | "LIV" | "NUT" | "HRT" | "BNJ" | "MEN" | "WOM" | "WGT" | "BSG" | "OTH";

export type Evidence = "Strong" | "Moderate" | "Limited";
export type Diet = "veg" | "egg" | "nonveg" | "vegan" | "jain";

export interface Area {
  id: AreaId;
  /** As in the workbook ("Gut health"). */
  name: string;
  /** For the snapshot tile ("Gut, Energy, Stress"). */
  short: string;
  /** Shown in PR1 only for this gender (R2–R4). */
  gender?: "male" | "female";
}

/** PR1 order, as listed in the spec. */
export const AREAS: Area[] = [
  { id: "ENE", name: "Energy", short: "Energy" },
  { id: "GUT", name: "Gut health", short: "Gut" },
  { id: "IMM", name: "Immunity", short: "Immunity" },
  { id: "STR", name: "Stress", short: "Stress" },
  { id: "SLP", name: "Sleep", short: "Sleep" },
  { id: "FOC", name: "Focus", short: "Focus" },
  { id: "SKN", name: "Skin, hair & nails", short: "Skin & hair" },
  { id: "FIT", name: "Fitness & recovery", short: "Fitness" },
  { id: "AGE", name: "Healthy ageing", short: "Ageing" },
  { id: "LIV", name: "Liver support", short: "Liver" },
  { id: "NUT", name: "Filling nutrient gaps", short: "Nutrient gaps" },
  { id: "HRT", name: "Heart health", short: "Heart" },
  { id: "BNJ", name: "Bones & joints", short: "Bones & joints" },
  { id: "MEN", name: "Men's wellness", short: "Men's wellness", gender: "male" },
  { id: "WOM", name: "Women's wellness", short: "Women's wellness", gender: "female" },
  { id: "WGT", name: "Weight management", short: "Weight" },
  { id: "BSG", name: "Blood sugar balance", short: "Blood sugar" },
  { id: "OTH", name: "Something else", short: "Something else" },
];
export const AREA = Object.fromEntries(AREAS.map((a) => [a.id, a])) as Record<AreaId, Area>;

/** Priority areas that are also a pillar: their pillar questions move onto the follow-up screen (R12). */
export const PILLAR_OVERLAP: Partial<Record<AreaId, string[]>> = {
  SLP: ["SL1", "SL2"],
  STR: ["ST1", "ST2"],
  GUT: ["DG1"],
  IMM: ["IM1"],
};

/** The four concerns that always go to a doctor first (R15): section 3 note only. */
export const DOCTOR_FIRST = new Set(["SLP-05", "LIV-03", "WOM-02", "WOM-06"]);

export interface SupplementLink {
  id: string;
  name: string;
  evidence: Evidence;
  /** Practical note (Supplements tab). */
  note: string;
  /** Extra note for this concern (links tab), e.g. "If tested low." */
  concernNote?: string;
}

export interface Concern {
  id: string;
  area: AreaId;
  label: string;
  /** Internal only; never shown. */
  coverage: string;
  /** Raw flag from the workbook (column F). */
  flag?: string;
  /** Internal note for the writer (column H). */
  reportNote?: string;
  doctorFirst: boolean;
  habits: { food: string[]; lifestyle: string[]; dietVariants?: string; personaliseWith: string[] };
  /** In table order. */
  supplements: SupplementLink[];
  fuyl:
    | { status: "ingredients"; ingredients: string[]; note?: string }
    | { status: "not_targeted" }
    | { status: "doctor_first" }
    | { status: "free_text" };
}

/** "Eat slowly. Jeera or saunf after meals." → ["Eat slowly", "Jeera or saunf after meals"] */
export function splitHabits(cell: string): string[] {
  return cell
    .split(/\.\s+(?=[A-Z0-9])/)
    .map((s) => s.trim().replace(/\.$/, ""))
    .filter(Boolean);
}

const AREA_BY_NAME = new Map(AREAS.map((a) => [a.name.toLowerCase(), a.id]));
const areaOf = (name: string, id: string): AreaId => {
  const fromName = AREA_BY_NAME.get(name.toLowerCase());
  const fromId = id.slice(0, 3) as AreaId;
  if (fromName && fromName !== fromId) throw new Error(`Concern ${id}: area "${name}" doesn't match its id`);
  if (!AREA[fromId]) throw new Error(`Concern ${id}: unknown area`);
  return fromId;
};

const SUPPLEMENT = new Map(raw.supplements.map((s) => [s.id, s]));
export const INGREDIENT_NAMES = new Set(raw.ingredients.map((i) => i.name));

function buildConcerns(): Concern[] {
  const habits = new Map(raw.habits.map((h) => [h.id, h]));
  const mapping = new Map(raw.mapping.map((m) => [m.concern, m]));
  const links = new Map<string, SupplementLink[]>();
  for (const l of raw.links) {
    const s = SUPPLEMENT.get(l.supplement);
    if (!s) throw new Error(`Link ${l.concern} → ${l.supplement}: unknown supplement`);
    const list = links.get(l.concern) ?? [];
    list.push({ id: s.id, name: s.name, evidence: l.evidence as Evidence, note: s.note, ...(l.note ? { concernNote: l.note } : {}) });
    links.set(l.concern, list);
  }
  return raw.concerns.map((c) => {
    const h = habits.get(c.id);
    const m = mapping.get(c.id);
    const fuyl: Concern["fuyl"] =
      !m || m.shows === "Hidden: free text"
        ? { status: "free_text" }
        : m.shows === "Hidden: doctor first"
          ? { status: "doctor_first" }
          : m.shows === "Not targeted"
            ? { status: "not_targeted" }
            : { status: "ingredients", ingredients: m.ingredients, ...(m.note ? { note: m.note } : {}) };
    return {
      id: c.id,
      area: areaOf(c.area, c.id),
      label: c.label,
      coverage: c.coverage,
      ...(c.flag ? { flag: c.flag } : {}),
      ...(c.reportNote ? { reportNote: c.reportNote } : {}),
      doctorFirst: DOCTOR_FIRST.has(c.id),
      habits: {
        food: h ? splitHabits(h.food) : [],
        lifestyle: h ? splitHabits(h.lifestyle) : [],
        ...(h?.dietVariants ? { dietVariants: h.dietVariants } : {}),
        personaliseWith: h?.personaliseWith ?? [],
      },
      supplements: links.get(c.id) ?? [],
      fuyl,
    };
  });
}

export const CONCERNS: Concern[] = buildConcerns();
export const CONCERN = Object.fromEntries(CONCERNS.map((c) => [c.id, c])) as Record<string, Concern>;
export const concernsOf = (area: AreaId) => CONCERNS.filter((c) => c.area === area);

/**
 * The option shown to the user. The NUT-xx labels carry a note for the content
 * team ("(from pillar answers)"); people never pick those, but the report names them.
 */
export const concernLabel = (id: string) => (CONCERN[id]?.label ?? id).replace(/\s*\((from|not asked)[^)]*\)\s*$/i, "").replace(/\s*\(from profile, not asked\)/i, "");

export const SUPPLEMENTS = raw.supplements;
export const INGREDIENTS = raw.ingredients;
export const WORKBOOK = raw;

/** Required lines, word for word (Safety and wording tab). */
function requiredLine(where: string): string {
  const row = raw.safety.requiredLines.find((r) => r.where === where);
  if (!row) throw new Error(`Required line "${where}" is missing from the workbook`);
  return row.text;
}

export const LINES = {
  footer: requiredLine("Report footer"),
  safetyTap: requiredLine("Section 1, safety tap"), // "You mentioned [condition/medication]. …"
  medicationReminder: requiredLine("Top of sections 4 and 5"),
  s4Intro: requiredLine("Section 4 intro"),
  pregnancy: requiredLine("Sections 4 and 5, pregnancy"),
  s5Footer: requiredLine("Section 5 footer"),
  notTargeted: requiredLine("Section 5, not targeted"),
  scoreNote: requiredLine("Score section"),
  bmiNote: requiredLine("BMI section"),
  limitReached: requiredLine("Limit reached screen"), // "… from {date}."
};

/** Under-18 message (Safety triggers, R1). */
export const UNDER_18_MESSAGE = (() => {
  const row = raw.safety.triggers.find((t) => t.rule === "R1");
  const m = row?.what.match(/"([^"]+)"/);
  return m?.[1] ?? "This assessment is for adults 18 and over. Please speak to a doctor or paediatric nutritionist.";
})();

/** Banned words and phrases, one entry per phrase (all forms listed in the workbook). */
export const BANNED: { phrase: string; why: string; instead: string }[] = raw.safety.banned.flatMap((b) =>
  b.phrase.startsWith("Doses or amounts") || b.phrase.startsWith("Competitor brand") || b.phrase.startsWith("Percentages or statistics")
    ? [] // handled by checker rule 2 (doses, percentages) and by only allowing table names
    : b.phrase
        .split(",")
        .map((p) => p.replace(/\(.*?\)/g, "").trim())
        // "controls or regulates blood sugar" → both phrases.
        .flatMap((p) => {
          const m = p.match(/^(\w+) or (\w+) (.+)$/);
          return m ? [`${m[1]} ${m[3]}`, `${m[2]} ${m[3]}`] : [p];
        })
        .filter(Boolean)
        .map((phrase) => ({ phrase, why: b.why, instead: b.instead })),
);

/** Shop link (stored discount link; UTM tags are added per channel). */
export const DISCOUNT = {
  code: "FUYLASSESSMENT10",
  link: "https://fuyl.in/discount/FUYLASSESSMENT10?redirect=%2Fproducts%2Ffuyl-complete",
};
