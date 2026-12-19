import type { Answers } from "@/std/flow";

/** Pillar answers by option label, as in the workbook's Score calculator. */
const LABELS: Record<string, string[]> = {
  N1: ["0–1", "2–3", "Exactly 4", "5 or more"],
  N2: ["None", "1 meal", "2 meals", "All 3 meals"],
  N3: ["Daily", "4–6 times a week", "1–3 times a week", "Rarely"],
  N4: ["Under 1 litre", "1–2 litres", "2–3 litres", "Over 3 litres"],
  SL1: ["Under 5", "5–6", "6–7", "7–9", "Over 9"],
  SL2: ["Almost never", "Sometimes", "Mostly", "Almost always"],
  ST1: ["Almost always", "Often", "Sometimes", "Rarely or never"],
  ST2: ["Almost never", "Rarely", "A few times a week", "Daily"],
  AC1: ["None", "1–2", "3–4", "5 or more"],
  AC2: ["Mostly sitting", "Some walking and moving", "On my feet most of the day"],
  DG1: ["Daily", "3–5 times a week", "1–2 times a week", "Never"],
  IM1: ["6 or more", "4–5", "2–3", "0–1"],
};

export const pillars = (byLabel: Record<string, string>): Record<string, string> =>
  Object.fromEntries(
    Object.entries(byLabel).map(([q, label]) => {
      const i = LABELS[q].indexOf(label);
      if (i < 0) throw new Error(`${q}: no option "${label}"`);
      return [q, String(i)];
    }),
  );

/** The Score calculator sample (Wellness Score 52). */
export const SAMPLE_PILLARS = pillars({
  N1: "2–3",
  N2: "1 meal",
  N3: "4–6 times a week",
  N4: "1–2 litres",
  SL1: "6–7",
  SL2: "Sometimes",
  ST1: "Often",
  ST2: "Rarely",
  AC1: "1–2",
  AC2: "Mostly sitting",
  DG1: "1–2 times a week",
  IM1: "2–3",
});

export const TOP_PILLARS = pillars({
  N1: "5 or more",
  N2: "All 3 meals",
  N3: "Rarely",
  N4: "Over 3 litres",
  SL1: "7–9",
  SL2: "Almost always",
  ST1: "Rarely or never",
  ST2: "Daily",
  AC1: "5 or more",
  AC2: "On my feet most of the day",
  DG1: "Never",
  IM1: "0–1",
});

/** A complete profile; override what a test needs. */
export function profile(over: Partial<Answers> & { pillarsOver?: Record<string, string> } = {}): Answers {
  const { pillarsOver, ...rest } = over;
  return {
    P1: "25-34",
    P2: "female",
    P3: { heightCm: 160, weightKg: 62 },
    P4: "veg",
    S1: { ids: ["none"] },
    S2: "no",
    PR1: { ids: ["GUT"] },
    F: { GUT: ["GUT-02"] },
    SU1: { ids: ["none"] },
    ...rest,
    A: { ...SAMPLE_PILLARS, ...(rest.A ?? {}), ...(pillarsOver ?? {}) },
  };
}

/** T02: the main example (6 concerns, compact mode). */
export const T02 = profile({
  PR1: { ids: ["GUT", "ENE", "STR"] },
  F: { GUT: ["GUT-02", "GUT-01"], ENE: ["ENE-02", "ENE-03"], STR: ["STR-01", "STR-04"] },
});
