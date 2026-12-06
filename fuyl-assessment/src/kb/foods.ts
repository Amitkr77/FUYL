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
  // ── Base of your plate (macros) ──
  {
    key: "grains",
    name: "Rice, roti or millets (1 katori rice or 2 rotis; an India-wide average)",
    from: grid("grains"),
    nutrients: { iron: 1.2, zinc: 1.0, magnesium: 36, "vitamin-b1": 0.12, "vitamin-b2": 0.05, folate: 10 },
  },
  {
    key: "pulses",
    name: "Dal, beans, chana, rajma or soy (1 katori)",
    from: grid("pulses"),
    nutrients: { iron: 2.0, folate: 60, zinc: 0.9, magnesium: 40, "vitamin-b1": 0.15, "vitamin-b2": 0.06 },
  },
  {
    key: "dairy",
    name: "Milk, curd or paneer (1 cup / 40 g paneer)",
    from: grid("dairy"),
    nutrients: { "vitamin-b12": 0.9, "vitamin-b2": 0.35, "vitamin-a": 60, zinc: 0.8, magnesium: 25, iodine: 30, folate: 10, iron: 0.2, "vitamin-c": 2 },
  },
  {
    key: "eggs",
    name: "Eggs (1 egg)",
    from: grid("animal"),
    when: { answer: "diet", in: ["eggetarian"] },
    nutrients: { "vitamin-b12": 0.5, "vitamin-d3": 40, "vitamin-a": 75, iron: 0.9, zinc: 0.6, folate: 22, "vitamin-b2": 0.25, iodine: 25, magnesium: 6, "vitamin-e": 0.5 },
  },
  {
    key: "animal",
    name: "Eggs, chicken, mutton or fish (1 egg or ~75 g cooked; an average)",
    from: grid("animal"),
    when: { answer: "diet", in: ["nonveg"] },
    nutrients: { "vitamin-b12": 1.0, "vitamin-d3": 70, "vitamin-a": 42, iron: 1.2, zinc: 1.55, folate: 13, "vitamin-b2": 0.2, iodine: 20, magnesium: 13, "vitamin-e": 0.25 },
  },
  // ── Protective foods (micros) ──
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
  {
    key: "nuts",
    name: "Nuts & seeds (1 small handful)",
    from: grid("nuts"),
    nutrients: { "vitamin-e": 3.5, magnesium: 60, zinc: 1.0, iron: 1.0, folate: 15, "vitamin-b1": 0.1 },
  },
  // Iodised salt (FSSAI standard): ~5 g/day at 15 ppm.
  { key: "iodised-salt", name: "Iodised salt (daily use)", from: { question: "iodised" }, nutrients: { iodine: 75 } },
];
