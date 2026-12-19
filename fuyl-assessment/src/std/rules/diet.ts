/**
 * Diet handling for section 3 food items.
 *
 * The workbook's "Diet variants" column is free text for the writer ("Vegan:
 * idli/dosa in place of curd."). The LLM gets that text; the fallback needs
 * exact items, so the variants are written out here as full food lists per diet.
 * A diet missing from a concern's entry uses the workbook's food habits as they
 * are. dietViolation() checks every food item (LLM or fallback) before it is shown.
 */
import type { Diet } from "./index";

type FoodLists = Partial<Record<Diet, string[]>>;

const VEG_DIETS: Diet[] = ["veg", "egg", "vegan", "jain"];
const each = (diets: Diet[], food: string[]): FoodLists => Object.fromEntries(diets.map((d) => [d, food]));

export const DIET_FOOD: Record<string, FoodLists> = {
  "GUT-03": { vegan: ["Fixed meal times", "Fibre at every meal", "Idli or dosa daily"] },
  "GUT-04": { vegan: ["Banana and khichdi when loose", "Less oily, spicy food"] },
  "GUT-06": { jain: ["Lighter dinner", "Ajwain with meals", "Stop at 80% full"] },
  "GUT-07": {
    vegan: ["Idli or dosa daily", "Banana, oats, onion, garlic", "Less sugar"],
    jain: ["Curd or idli/dosa daily", "Raw banana and oats", "Less sugar"],
  },
  "GUT-08": { vegan: ["Mix of dals, millets, fruits, vegetables", "Idli or dosa daily", "Less packaged food"] },
  "ENE-03": { nonveg: ["Dals, leafy greens, chana with lemon or amla", "Eggs, fish or meat for iron and B12", "Don't skip breakfast"] },
  "STR-04": { vegan: ["No caffeine after 3 pm", "Herbal tea at night"] },
  "IMM-03": { jain: ["Seasonal fruits, amla, citrus", "Tulsi in tea"] },
  "IMM-04": { vegan: ["Colourful fruit and veg daily", "Idli, dosa or other fermented foods"] },
  "FOC-03": each(VEG_DIETS, ["Walnuts and seeds weekly", "Flax or chia seeds most days"]),
  "SKN-01": { nonveg: ["Protein at every meal", "Dals and leafy greens for iron", "Eggs and fish for protein and iron"] },
  "SKN-03": { vegan: ["Nuts, seeds, a little oil in meals", "Enough water"] },
  "SKN-04": { vegan: ["Less sugar and fried food"] },
  "FIT-04": {
    veg: ["Protein at every meal: paneer, soy, dals, curd", "Enough total calories"],
    jain: ["Protein at every meal: paneer, soy, dals, curd", "Enough total calories"],
    egg: ["Protein at every meal: paneer, dals, curd, eggs", "Enough total calories"],
    nonveg: ["Protein at every meal: eggs, chicken, fish, dals", "Enough total calories"],
    vegan: ["Protein at every meal: soy, tofu, dals", "Enough total calories"],
  },
  "FIT-05": { vegan: ["Banana and coconut water", "Enough water"] },
  "AGE-01": { vegan: ["Protein at every meal", "Calcium from ragi, tofu, sesame"] },
  "AGE-02": each(VEG_DIETS, ["Nuts, seeds, berries", "Walnuts and flax"]),
  "NUT-01": { vegan: ["Tofu, soy, sprouts, fortified foods daily", "Lemon with iron-rich meals"] },
  "NUT-03": {
    veg: ["Fortified milk, mushrooms"],
    jain: ["Fortified milk"],
    egg: ["Eggs, fortified milk"],
    vegan: ["Fortified plant milk, mushrooms"],
  },
  "NUT-04": { vegan: ["Quick options: fruit, nuts, roasted chana", "Prep breakfast the night before"] },
  "HRT-01": { vegan: ["Oats, dals, nuts", "Less fried food"] },
  "BNJ-01": each(VEG_DIETS, ["Turmeric in cooking", "Walnuts or flax"]),
  "BNJ-02": { vegan: ["Calcium from ragi, tofu, sesame"] },
  "WOM-01": { jain: ["Less salt and caffeine before periods", "Warm jeera water"] },
  "WOM-03": { nonveg: ["Iron-rich foods with lemon or amla", "Eggs, meat or fish for iron", "No tea with meals"] },
  "WOM-04": { vegan: ["Calcium from ragi, tofu, sesame", "Less caffeine and spicy food"] },
  "WOM-05": { vegan: ["Calcium from ragi, tofu, sesame"] },
  "WGT-05": { vegan: ["An extra snack: nuts, banana, tofu", "Oil in meals"] },
};

/** Food items for this concern and diet (workbook habits unless a variant is written out above). */
export function foodFor(concernId: string, base: string[], diet: Diet): string[] {
  return DIET_FOOD[concernId]?.[diet] ?? base;
}

const MEAT = /\b(meat|chicken|mutton|fish|seafood|prawns?|shrimp|beef|pork|lamb)\b/i;
const EGG = /\beggs?\b/i;
const DAIRY = /\b(milk|curd|paneer|ghee|butter|cheese|dairy|yogh?urt|buttermilk|lassi|whey|honey|raita)\b/i;
const JAIN = /\b(onions?|garlic|ginger|potato(es)?|mushrooms?)\b/i;
/** "fortified plant milk", "coconut milk": not dairy. */
const PLANT_MILK = /\b(plant|soy|almond|oat|coconut)\s+milk\b/gi;

/** Why a food item doesn't fit this diet, or null. */
export function dietViolation(item: string, diet: Diet): string | null {
  if (diet === "nonveg") return null;
  if (MEAT.test(item)) return "meat or fish";
  if (diet !== "egg" && EGG.test(item)) return "eggs";
  if (diet === "vegan" && DAIRY.test(item.replace(PLANT_MILK, ""))) return "dairy";
  if (diet === "jain" && JAIN.test(item)) return "onion, garlic or root vegetables";
  return null;
}
