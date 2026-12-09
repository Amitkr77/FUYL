import type { FoodSource } from "@/engine";

/**
 * Food groups for the "estimated from your diet" nutrient intake.
 *
 * DRAFT — for nutritionist review. Typical amounts per serving, rounded, from
 * the Indian Food Composition Tables (IFCT 2017, NIN) for common Indian
 * portions; fortified foods follow FSSAI fortification standards. They give a
 * rough estimate from a short questionnaire, not a measurement — the report
 * says so. Units match the nutrient reference values (mg / mcg / IU).
 *
 * Only nutrients with reasonable food data are estimated (iron, zinc,
 * magnesium, folate, B1, B2, B12, vitamins A, C, D, E, iodine); the rest show
 * "one serve vs daily need" only.
 */
const grid = (row: string) => ({ question: "diet_week", row });

export const FOODS: FoodSource[] = [
  // ── Macros: carbs & protein ──
  {
    key: "grains",
    name: "Carbs: rice, roti or millets (1 katori rice or 2 rotis; India-wide average)",
    from: grid("grains"),
    nutrients: { iron: 1.2, zinc: 1.0, magnesium: 36, "vitamin-b1": 0.12, "vitamin-b2": 0.05, folate: 10 },
  },
  // One "protein" row; what a serving is made of follows the diet (a typical mix).
  {
    key: "protein-veg",
    name: "Protein, vegetarian: ~60% dal/beans, ~40% milk/curd/paneer (per serving)",
    from: grid("protein"),
    when: { not: { answer: "diet", in: ["vegan", "eggetarian", "nonveg"] } },
    nutrients: { iron: 1.3, folate: 40, zinc: 0.86, magnesium: 34, "vitamin-b1": 0.09, "vitamin-b2": 0.18, "vitamin-b12": 0.36, "vitamin-a": 24, iodine: 12, "vitamin-c": 0.8 },
  },
  {
    key: "protein-vegan",
    name: "Protein, vegan: dal, beans, chana or soy (1 katori)",
    from: grid("protein"),
    when: { answer: "diet", in: ["vegan"] },
    nutrients: { iron: 2.0, folate: 60, zinc: 0.9, magnesium: 40, "vitamin-b1": 0.15, "vitamin-b2": 0.06 },
  },
  {
    key: "protein-egg",
    name: "Protein, eggetarian: ~50% dal, ~30% dairy, ~20% eggs (per serving)",
    from: grid("protein"),
    when: { answer: "diet", in: ["eggetarian"] },
    nutrients: { iron: 1.24, folate: 37, zinc: 0.81, magnesium: 29, "vitamin-b1": 0.08, "vitamin-b2": 0.19, "vitamin-b12": 0.37, "vitamin-a": 33, iodine: 14, "vitamin-c": 0.6, "vitamin-d3": 8, "vitamin-e": 0.1 },
  },
  {
    key: "protein-nonveg",
    name: "Protein, non-veg: ~40% dal, ~25% dairy, ~35% eggs/chicken/fish (per serving)",
    from: grid("protein"),
    when: { answer: "diet", in: ["nonveg"] },
    nutrients: { iron: 1.27, folate: 31, zinc: 1.1, magnesium: 27, "vitamin-b1": 0.06, "vitamin-b2": 0.18, "vitamin-b12": 0.58, "vitamin-a": 30, iodine: 14.5, "vitamin-c": 0.5, "vitamin-d3": 24.5, "vitamin-e": 0.09 },
  },
  // ── Micros: vitamins & fibre ──
  {
    key: "veg",
    name: "Vegetables and leafy greens (1 katori; about 40% greens)",
    from: grid("veg"),
    nutrients: { iron: 1.1, folate: 36, "vitamin-a": 156, "vitamin-c": 15, magnesium: 25, "vitamin-e": 0.4 },
  },
  {
    key: "fruits",
    name: "Fruit (1 medium fruit)",
    from: grid("fruits"),
    nutrients: { "vitamin-c": 40, folate: 20, "vitamin-a": 30, magnesium: 10 },
  },
  // Iodised salt (FSSAI standard): ~5 g/day at 15 ppm.
  { key: "iodised-salt", name: "Iodised salt (daily use)", from: { question: "iodised" }, nutrients: { iodine: 75 } },
];
