import type { Answers, AssessmentResult, CoverStatus, GapReport, NotCovered, NutrientGap, NutrientRow } from "./types";

/**
 * "Your gaps": the nutrients the person's usual meals fall shortest on, why
 * (from their own answers), and how much one serve of COMPLETE+ fills.
 * Plus what COMPLETE+ doesn't cover (calcium, protein) with food tips.
 *
 * DRAFT wording and thresholds — for nutritionist review.
 */

const MAX_GAPS = 5;
/** Gaps one serve leaves well short (under STILL_LOW %) are added even outside the top 5, up to MAX_WITH_LOW. */
const STILL_LOW = 50;
const MAX_WITH_LOW = 7;
/** Meals + one serve as a share of the daily need → the status shown everywhere in the report. */
export function coverStatus(totalPct: number): CoverStatus {
  return totalPct >= 100 ? "covered" : totalPct >= 90 ? "almost" : "partly";
}

const NAMES: Record<string, string> = { "vitamin-b12": "B12", "vitamin-d3": "vitamin D", iron: "iron" };
const short = (n: string) => n.replace(/\s*\(.*\)$/, "");

type Diet = "vegan" | "veg" | "jain" | "eggetarian" | "nonveg" | undefined;

function read(answers: Answers) {
  const diet = answers.diet?.values?.[0] as Diet;
  const grid = answers.diet_week?.grid ?? {};
  const freq = (row: string) => {
    const v = grid[row];
    return v === "never" ? "rarely" : v === "w1" ? "only once or twice a week" : undefined;
  };
  const plant = diet === "vegan" || diet === "veg" || diet === "jain" || diet === "eggetarian";
  const dietWord = diet === "vegan" ? "You're vegan" : diet === "eggetarian" ? "Your diet is mostly vegetarian" : "You're vegetarian";
  return {
    diet,
    plant,
    dietWord,
    sun: answers.sun?.values?.[0],
    teaWithMeals: answers.tea_meals?.values?.[0] === "usually",
    nuts: answers.nuts_seeds?.values?.[0] === "never" ? "rarely" : answers.nuts_seeds?.values?.[0] === "w1" ? "only once or twice a week" : undefined,
    /** Eats nuts or seeds a few times a week or more (so the "little on the plate" wording doesn't fit). */
    nutsOften: ["w3", "d1"].includes(answers.nuts_seeds?.values?.[0] ?? ""),
    supplements: new Set(answers.supplements?.values ?? []),
    heavyPeriods: Boolean(answers.periods?.values?.includes("heavy")),
    low: {
      grains: freq("grains"),
      protein: freq("protein"),
      veg: freq("veg"),
      fruits: freq("fruits"),
    },
  };
}

type Ctx = ReturnType<typeof read>;

/** Reasons, from the person's answers only, most specific first. */
function reasonsFor(key: string, c: Ctx): string[] {
  const r: (string | false | undefined)[] = [];
  const protein = c.low.protein && `You eat protein foods ${c.low.protein}`;
  const veg = c.low.veg && `You eat vegetables or greens ${c.low.veg}`;
  const fruit = c.low.fruits && `You eat fruit ${c.low.fruits}`;
  const grains = c.low.grains && `You eat rice, roti or millets ${c.low.grains}`;
  const nuts = c.nuts && `You eat nuts or seeds ${c.nuts}`;
  // Supplements they already take aren't in the food estimate: say so first.
  const supp: Record<string, string> = { "vitamin-b12": "b12", "vitamin-d3": "vitd", iron: "iron" };
  if (supp[key] && c.supplements.has(supp[key])) r.push(`You already take a ${NAMES[key]} supplement, which isn't counted here — check the total with your doctor`);
  else if (supp[key] && c.supplements.has("multi")) r.push("You already take a multivitamin, which isn't counted here — check the total with your doctor");
  switch (key) {
    case "vitamin-b12":
      r.push(c.plant && `${c.dietWord} — B12 comes almost only from animal foods`, protein);
      break;
    case "vitamin-d3":
      r.push(
        c.sun === "lots" && "Food gives little vitamin D, but you get plenty of sun, which makes most of it — so your real gap is likely smaller",
        c.sun === "rarely" && "You get hardly any sun — your body makes most of its vitamin D from sunlight",
        c.sun === "some" && "You get some sun, but few foods contain vitamin D",
        c.diet === "vegan" && "You're vegan — the few foods with vitamin D (eggs, fish, fortified milk) are off your plate",
        !c.sun && "Few foods contain vitamin D — most of it comes from sunlight",
      );
      break;
    case "iron":
      r.push(
        c.heavyPeriods && "Heavy periods raise your iron needs",
        c.teaWithMeals && "You usually have tea or coffee with meals, which cuts how much iron you absorb",
        c.plant && `${c.dietWord} — iron from plants is harder to absorb`,
        veg,
        protein,
      );
      break;
    case "zinc":
      r.push(c.diet === "vegan" && "You're vegan — zinc from plants is harder to absorb", protein);
      break;
    case "folate":
      r.push(veg, fruit, protein);
      break;
    case "vitamin-c":
      r.push(fruit, veg);
      break;
    case "vitamin-a":
      r.push(veg, fruit);
      break;
    case "magnesium":
      r.push(nuts, veg, grains, protein);
      break;
    case "vitamin-b1":
      r.push(grains, protein);
      break;
    case "vitamin-b2":
      r.push(c.diet === "vegan" && "You're vegan — milk and curd are a main source of B2", protein, veg);
      break;
    case "vitamin-e":
      r.push(nuts, veg, protein);
      break;
  }
  const out = [...new Set(r.filter((x): x is string => Boolean(x)))].slice(0, 2);
  if (out.length) return out;
  if (c.nutsOften && (key === "vitamin-e" || key === "magnesium")) return ["Your meals give less than your daily need, even with the nuts and seeds you eat"];
  const fallback: Record<string, string> = {
    "vitamin-e": "Vitamin E comes mostly from nuts, seeds and plant oils, which a typical Indian plate has little of",
    magnesium: "Magnesium comes mostly from whole grains, nuts, seeds and greens, and refined grains lose most of it",
    "vitamin-a": "Vitamin A comes mostly from orange and yellow vegetables, fruit and greens",
    folate: "Folate comes mostly from leafy greens, dal and beans",
    "vitamin-b2": "B2 comes mostly from milk, curd, eggs and leafy greens",
    zinc: "Zinc comes mostly from dal, nuts, seeds, eggs and meat, and less of it is absorbed from plant foods",
    "vitamin-b1": "B1 comes mostly from whole grains and dal; polished rice and maida lose most of it",
  };
  return [fallback[key] ?? "Your usual meals give less than your daily need"];
}

/** A food tip for what one serve leaves uncovered. */
function tipFor(key: string, c: Ctx): string | undefined {
  switch (key) {
    case "iron":
      return `Eat dal, rajma, chana or leafy greens${c.plant ? "" : ", eggs or meat"} with lemon or amla at the same meal, and keep tea or coffee an hour away from meals.${c.heavyPeriods ? " As your periods are heavy, ask your doctor about a haemoglobin test." : ""}`;
    case "magnesium":
      return "Add a handful of nuts or seeds, whole grains like ragi or bajra, and leafy greens.";
    case "zinc":
      return `Add dal, chana, pumpkin seeds or nuts${c.plant ? "" : ", or eggs, chicken or fish"} to most days.`;
    case "folate":
      return "Eat leafy greens like palak or methi, and dal or rajma, most days.";
    case "vitamin-a":
      return "Eat orange and yellow foods (carrot, papaya, mango) and leafy greens.";
    case "vitamin-e":
      return "Add nuts and seeds — almonds, sunflower seeds or peanuts.";
    case "vitamin-b1":
      return "Choose whole grains and dal over refined rice and maida.";
    case "vitamin-b2":
      return c.diet === "vegan" ? "Add almonds, mushrooms and leafy greens." : "Add milk, curd, eggs or leafy greens.";
    case "vitamin-c":
      return "Add a fruit a day — guava, amla or orange.";
    default:
      return undefined;
  }
}

function notCovered(c: Ctx): NotCovered[] {
  const calcium =
    c.diet === "vegan"
      ? "Get it from fortified plant milk, tofu, ragi and sesame (til)."
      : "Get it from milk, curd or paneer, plus ragi and sesame (til).";
  const protein =
    c.diet === "vegan"
      ? "Include dal, soy, tofu, chana or peanuts in most meals."
      : c.diet === "nonveg"
        ? "Include eggs, chicken, fish, dal or paneer in most meals."
        : c.diet === "eggetarian"
          ? "Include dal, paneer, curd or eggs in most meals."
          : "Include dal, paneer, curd or milk in most meals.";
  return [
    { key: "calcium", name: "Calcium", text: "COMPLETE+ doesn't contain calcium.", tip: calcium },
    {
      key: "protein",
      name: "Protein",
      text: c.low.protein ? `COMPLETE+ isn't a protein source, and you eat protein foods ${c.low.protein}.` : "COMPLETE+ isn't a protein source.",
      tip: protein,
      ...(c.low.protein ? { low: true } : {}),
    },
  ];
}

export function buildGaps(answers: Answers, nutrients: AssessmentResult["nutrients"]): GapReport | undefined {
  if (!nutrients?.dietEstimated) return undefined;
  const global = nutrients.primary === "global";
  const need = (r: NutrientRow) => (global ? r.global : r.india);
  const serve = (r: NutrientRow) => (global ? r.globalPct : r.indiaPct);
  const c = read(answers);
  const items: NutrientGap[] = nutrients.rows
    .filter((r) => r.diet !== undefined && need(r) > 0)
    .map((r) => ({ r, diet: ((r.diet ?? 0) / need(r)) * 100 }))
    .filter((x) => x.diet < 100)
    .sort((a, b) => a.diet - b.diet)
    .filter((x, i) => i < MAX_GAPS || x.diet + serve(x.r) < STILL_LOW)
    .slice(0, MAX_WITH_LOW)
    .map(({ r, diet }) => {
      // Same rounding as the nutrient list: whole % of the daily need.
      const dietPct = Math.round(diet);
      const servePct = serve(r);
      const totalPct = dietPct + servePct;
      const status = coverStatus(totalPct);
      const tip = status === "covered" ? undefined : tipFor(r.key, c);
      return { key: r.key, name: short(r.name), dietPct, servePct, totalPct, filled: status === "covered", status, reasons: reasonsFor(r.key, c), ...(tip ? { tip } : {}) };
    });
  return { primary: global ? "global" : "india", items, notCovered: notCovered(c) };
}
