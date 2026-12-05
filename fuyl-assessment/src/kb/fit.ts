/**
 * "Where FUYL fits" copy for the summary report: for each focus area, a short
 * headline in the person's terms and the support phrase that ends the line
 * "FUYL contains A, B and C for … ." DRAFT — claim-safe wording for review.
 */
export const AREA_FIT: Record<string, { title: string; support: string }> = {
  energy: { title: "Energy that runs out", support: "energy health support" },
  sleep: { title: "Sleep that isn't restoring you", support: "sleep health support" },
  stress: { title: "Stress load and switching off", support: "stress health support" },
  focus: { title: "Focus and mental clarity", support: "focus and cognitive health support" },
  gut: { title: "Digestion and gut comfort", support: "digestive health support" },
  immunity: { title: "Catching every cold going", support: "immune health support" },
  skin: { title: "Skin, hair and nails", support: "skin, hair and nail health support" },
  fitness: { title: "Training and recovery", support: "fitness and recovery support" },
  ageing: { title: "Ageing well", support: "healthy ageing support" },
  liver: { title: "Liver and everyday load", support: "liver health support" },
  nutrients: { title: "Fruit, vegetable and nutrient intake", support: "antioxidant and nutrition health support" },
  heart: { title: "Looking after your heart", support: "heart health support" },
  bones: { title: "Bones and joints", support: "bone and joint health support" },
  men: { title: "Men's energy and vitality", support: "men's health support" },
  women: { title: "Women's changing needs", support: "women's health support" },
  weight: { title: "Eating well while managing weight", support: "everyday nutrition support while you manage your weight" },
  sugar: { title: "Steadier energy after meals", support: "carbohydrate metabolism support" },
};

export const FIT_DISCLAIMER = "FUYL is a dietary supplement, not a replacement for a varied diet.";
