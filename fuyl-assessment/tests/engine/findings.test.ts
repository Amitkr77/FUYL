import { describe, expect, it } from "vitest";
import { buildResult, maxScores, type Answers } from "@/engine";
import { legacyKnowledgeBase as seedKnowledgeBase } from "../fixtures/legacyKb";
import { KnowledgeBaseSchema } from "@/kb/schema";

const kb = seedKnowledgeBase();

const base: Answers = {
  name: { text: "Riya" },
  sex: { values: ["female"] },
  age: { number: 31 },
  pregnancy: { values: ["no"] },
  diet: { values: ["veg"] },
};

describe("focus areas", () => {
  it("only the focus-area question is capped (at 3), and the seed validates", () => {
    expect(kb.questions.filter((q) => q.maxSelect).map((q) => [q.key, q.maxSelect])).toEqual([["priorities", 3]]);
    expect(KnowledgeBaseSchema.safeParse(kb).success).toBe(true);
  });

  it("match % stays calibrated: scoreTop caps what counts toward the maximum", () => {
    const capped = maxScores(kb);
    const uncapped = maxScores({ ...kb, questions: kb.questions.map((q) => ({ ...q, scoreTop: undefined })) });
    // Without scoreTop, picking-everything would inflate the maximum and shrink everyone's %.
    expect(Object.keys(capped).some((a) => uncapped[a] > capped[a])).toBe(true);
  });

  it("the report's focus areas are exactly the ones picked — nothing added", () => {
    const picks = ["energy", "gut", "immunity"];
    const r = buildResult(kb, { ...base, priorities: { values: picks }, checkin: { values: ["sleep", "stress"] } });
    expect(r.areas.map((a) => a.key).sort()).toEqual([...picks].sort());
    // Check-in ticks outside the focus areas are reported as mentioned, not as focus areas.
    expect(r.alsoNoted?.map((n) => n.key)).toEqual(expect.arrayContaining(["sleep", "stress"]));
  });
});

describe("India vs global nutrient comparison", () => {
  it("covers all 19 vitamins and minerals with per-sex values", () => {
    const r = buildResult(kb, { ...base, priorities: { values: ["energy"] } });
    expect(r.nutrients?.basis).toBe("female");
    expect(r.nutrients?.rows).toHaveLength(19);
    const iron = r.nutrients!.rows.find((x) => x.key === "iron")!;
    expect(iron).toMatchObject({ amount: 3, unit: "mg", india: 29, global: 18 });
    expect(iron.indiaPct).toBe(10);
  });

  it("men's India values reproduce the %RDA printed on the label", () => {
    const r = buildResult(kb, { ...base, sex: { values: ["male"] }, pregnancy: undefined as never, priorities: { values: ["energy"] } });
    for (const row of r.nutrients!.rows) {
      const label = kb.ingredients.find((i) => i.key === row.key)!.rda!;
      expect(Math.abs(row.indiaPct - label)).toBeLessThanOrEqual(1);
    }
  });

  it("'prefer not to say' uses the higher (stricter) value of the two", () => {
    const r = buildResult(kb, { ...base, sex: { values: ["na"] }, priorities: { values: ["energy"] } });
    expect(r.nutrients?.basis).toBe("adult");
    expect(r.nutrients!.rows.find((x) => x.key === "iron")!.india).toBe(29);
  });
});

describe("summary of findings", () => {
  it("without a food check: leads with the focus areas, then a few short points", () => {
    const r = buildResult(kb, { ...base, priorities: { values: ["energy", "sleep"] } });
    expect(r.findings!.headline).toMatch(/^Riya, your chosen focus areas are /);
    const kinds = r.findings!.points.map((p) => p.kind);
    expect(kinds).toContain("safety");
    expect(kinds).not.toContain("focus"); // already in the headline
    expect(r.findings!.points.length).toBeLessThanOrEqual(5);
    expect(r.findings!.points.find((p) => p.kind === "safety")!.text).toBe("No safety concerns came up in your answers.");
  });

  it("with a food check: the headline says what's missing and how much one serve fills", () => {
    const r = buildResult(kb, {
      ...base,
      diet: { values: ["vegan"] },
      priorities: { values: ["energy", "sleep"] },
      diet_week: { grid: { grains: "d2", protein: "w3", veg: "d1", fruits: "w1" } },
    });
    const gaps = r.gaps!.items;
    expect(gaps.length).toBeGreaterThan(0);
    expect(r.findings!.headline.startsWith(`Riya, your meals are low in ${gaps.length} nutrients. One daily serve of COMPLETE+ `)).toBe(true);
    const kinds = r.findings!.points.map((p) => p.kind);
    expect(kinds.slice(0, 2)).toEqual(["diet", "focus"]);
    expect(r.findings!.points.length).toBeLessThanOrEqual(5);
  });

  it("shows the overall wellness score only when 3+ areas were assessed", () => {
    const thin = buildResult(kb, { ...base, priorities: { values: ["energy"] } });
    if (thin.wellness && thin.wellness.pillars.length < 3) expect(thin.findings!.points.find((p) => p.kind === "wellness")!.text).toMatch(/too few for an overall score/);
  });

  it("names doctor checks when a consult rule fires", () => {
    const r = buildResult(kb, {
      ...base,
      priorities: { values: ["energy"] },
      health_gate: { values: ["yes"] },
      conditions: { values: ["thyroid"] },
      medications: { values: ["thyroid"] },
    });
    expect(r.findings!.points.find((p) => p.kind === "safety")!.text).toMatch(/^Check with your doctor before starting:/);
  });
});

describe("report visuals data", () => {
  const r = buildResult(kb, { ...base, priorities: { values: ["energy", "sleep"] }, checkin: { values: ["tired", "sleep"] } });

  it("profile covers only areas the answers touched (0–100), flagging the ones in the report", () => {
    expect(r.profile!.length).toBeLessThan(kb.areas.length);
    for (const p of r.profile!) expect(p.isPriority || p.match > 0).toBe(true);
    for (const p of r.profile!) {
      expect(p.match).toBeGreaterThanOrEqual(0);
      expect(p.match).toBeLessThanOrEqual(100);
    }
    const shown = r.profile!.filter((p) => p.shown).map((p) => p.key).sort();
    expect(shown).toEqual(r.areas.map((a) => a.key).sort());
    // The profile's % for a shown area equals the area card's %.
    for (const a of r.areas) expect(r.profile!.find((p) => p.key === a.key)!.match).toBe(a.match);
  });

  it("blends are ranked by mg, skip 'Other Ingredients', and count the ingredients matched to the person", () => {
    const mg = r.blends!.filter((b) => b.mg).map((b) => b.mg!);
    expect(mg).toEqual([...mg].sort((a, b) => b - a));
    expect(r.blends!.some((b) => b.name === "Other Ingredients")).toBe(false);
    const totalForYou = r.blends!.reduce((s, b) => s + b.forYou, 0);
    expect(totalForYou).toBe(r.coverage.ingredientCount);
    expect(r.blends!.find((b) => b.name === "Probiotics")!.mg).toBeUndefined();
  });

  it("each nutrient row carries both sexes' India and global needs, and its kind", () => {
    const iron = r.nutrients!.rows.find((x) => x.key === "iron")!;
    expect(iron.ref).toMatchObject({ india: { male: 19, female: 29 }, global: { male: 8, female: 18 } });
    expect(iron.ref?.byAge?.["51-70"]?.global).toEqual({ male: 8, female: 8 }); // women need less iron from 51
    expect(iron.kind).toBe("mineral");
    expect(r.nutrients!.rows.find((x) => x.key === "vitamin-c")!.kind).toBe("vitamin");
    expect(r.nutrients!.rows.filter((x) => x.kind === "mineral")).toHaveLength(6);
  });
});

describe("built-in reference fallback (until a reviewed version is published)", () => {
  it("fills missing India/global values, but never overrides values set in the admin", async () => {
    const { withReferenceDefaults } = await import("@/kb");
    const stripped = { ...kb, ingredients: kb.ingredients.map((i) => ({ ...i, nutrient: undefined })) };
    expect(buildResult(stripped, base).nutrients).toBeUndefined();

    const filled = withReferenceDefaults(stripped);
    expect(buildResult(filled, base).nutrients?.rows).toHaveLength(19);

    const edited = {
      ...stripped,
      ingredients: stripped.ingredients.map((i) =>
        i.key === "iron" ? { ...i, nutrient: { amount: 3, unit: "mg", india: { male: 20, female: 30 }, global: { male: 8, female: 18 } } } : i,
      ),
    };
    const iron = buildResult(withReferenceDefaults(edited), base).nutrients!.rows.find((r) => r.key === "iron")!;
    expect(iron.india).toBe(30);
  });
});
