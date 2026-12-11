import type { Concern, Condition, Option, Question } from "@/engine";
import { concernsFor } from "./concerns";

/**
 * The assessment (draft — for nutritionist review). Every question feeds one
 * part of the summary report, and each card says which:
 *
 *   A · about      — fixed basics: name, sex/age, pregnancy, height & weight
 *                    (BMI) and the priorities (any number)
 *   B · lifestyle  — "Health score": the pillar facts (nutrition incl. protein,
 *                    sleep, stress, activity, digestion, immunity) and
 *                    smoking/alcohol (→ report section 1). Asked first, for everyone.
 *   C · feel       — "Your priorities": for each chosen area, what exactly the
 *                    concern is, then a short follow-up per concern that makes
 *                    the advice specific (→ report sections 2, 3 and 4)
 *   D · safety     — fixed: conditions, medicines, allergies
 *
 * Sleep quality and digestion are skipped when sleep / gut is a priority: the
 * priority questions cover them in more detail.
 */

const chosen = (areas: string[]): Condition => ({ answer: "priorities", in: areas });
const notChosen = (areas: string[]): Condition => ({ not: chosen(areas) });
const none = (label = "None of these"): Option => ({ value: "none", label, exclusive: true, summary: null });

// ─── A · About you ──────────────────────────────────────────────────────────

const about: Question[] = [
  {
    key: "name",
    block: "about",
    order: 1,
    type: "text",
    tier: "core",
    isNameQuestion: true,
    prompt: "Let's get started. What should we call you?",
    why: "We'll use your first name to personalise your questions and your report. That's it.",
    placeholder: "First name",
    maxLength: 40,
  },
  {
    key: "sex",
    screen: "basics",
    block: "about",
    order: 2,
    type: "single",
    tier: "core",
    prompt: "Nice to meet you, {name}. Which best describes you?",
    why: "Nutrient needs differ between bodies — for example iron needs, and whether we should ask about pregnancy.",
    summaryTemplate: "You identify as {answer}.",
    options: [
      { value: "female", label: "Female", summary: "female" },
      { value: "male", label: "Male", summary: "male" },
      { value: "na", label: "Prefer not to say", summary: null },
    ],
  },
  {
    key: "age",
    screen: "basics",
    block: "about",
    order: 3,
    type: "number",
    tier: "core",
    prompt: "How old are you?",
    why: "COMPLETE+ is formulated for adults aged 19 and above, and nutrient needs change with age.",
    placeholder: "Age in years",
    min: 13,
    max: 99,
    unit: "years",
    summaryTemplate: "You're {answer} years old.",
    bands: [
      { max: 18, flags: ["under_19"], summary: null },
      { min: 19, max: 39, summary: "{value}" },
      { min: 40, max: 54, summary: "{value}", reason: "You're over 40, when bone and heart health deserve more attention", effects: [{ area: "ageing", weight: 3 }] },
      { min: 55, summary: "{value}", reason: "You're over 55, when bones, heart and B12 absorption need extra support", effects: [{ area: "ageing", weight: 5 }, { area: "nutrients", weight: 2 }] },
    ],
  },
  {
    key: "country",
    screen: "basics",
    block: "about",
    order: 4,
    type: "single",
    tier: "core",
    prompt: "Do you live in India?",
    why: "We compare your nutrients with India's guidelines (ICMR-NIN) if you live in India, or global ones if you don't — and use the matching BMI ranges.",
    summaryTemplate: "You live {answer}.",
    options: [
      { value: "in", label: "Yes", summary: "in India" },
      { value: "other", label: "No", summary: "outside India" },
    ],
  },
  {
    key: "pregnancy",
    block: "about",
    order: 6,
    type: "single",
    tier: "core",
    prompt: "Are you currently pregnant, breastfeeding, or trying to conceive?",
    why: "Some herbal ingredients aren't recommended during pregnancy or breastfeeding, so we always check.",
    showIf: {
      all: [{ answer: "sex", in: ["female", "na"] }, { number: "age", gte: 19, lte: 50 }],
    },
    summaryTemplate: "{answer}.",
    options: [
      { value: "pregnant", label: "I'm pregnant", flags: ["pregnant"], summary: "You're pregnant" },
      { value: "breastfeeding", label: "I'm breastfeeding", flags: ["breastfeeding"], summary: "You're breastfeeding" },
      { value: "ttc", label: "I'm trying to conceive", flags: ["ttc"], summary: "You're trying to conceive" },
      { value: "no", label: "None of these", summary: null },
    ],
  },
  {
    key: "height",
    screen: "body",
    block: "about",
    order: 7,
    type: "number",
    tier: "core",
    prompt: "How tall are you?",
    helper: "In centimetres — for example 165 cm is about 5 ft 5 in.",
    why: "With your weight, this gives your BMI — a quick check of whether your weight is in a healthy range for your height.",
    placeholder: "Height in cm",
    min: 120,
    max: 220,
    unit: "cm",
    summaryTemplate: "You're {answer} tall.",
  },
  {
    key: "weight",
    screen: "body",
    block: "about",
    order: 8,
    type: "number",
    tier: "core",
    prompt: "And your weight?",
    helper: "In kilograms — a rough figure is fine.",
    why: "With your height, this gives your BMI. It stays private and is only used for your report.",
    placeholder: "Weight in kg",
    min: 30,
    max: 200,
    unit: "kg",
    summaryTemplate: "You weigh {answer}.",
  },
  {
    key: "priorities",
    block: "about",
    order: 9,
    type: "multi",
    tier: "core",
    scoreTop: 3,
    isPriorityQuestion: true,
    prompt: "{name}, what would you like to improve?",
    helper: "Pick as many as you like — we'll ask a few short questions about each one.",
    manyNote: { over: 3, text: "Each extra area adds 2–3 short questions, so your assessment will be a little longer than usual." },
    why: "Your report is built around these: what's behind each one, what helps, and how COMPLETE+ fits.",
    summaryTemplate: "Your priorities are {answer}.",
    options: [
      { value: "energy", label: "Energy", summary: "energy", effects: [{ area: "energy", weight: 6 }] },
      { value: "gut", label: "Gut health", summary: "gut health", effects: [{ area: "gut", weight: 6 }] },
      { value: "immunity", label: "Immunity", summary: "immunity", effects: [{ area: "immunity", weight: 6 }] },
      { value: "stress", label: "Stress", summary: "managing stress", effects: [{ area: "stress", weight: 6 }] },
      { value: "sleep", label: "Sleep", summary: "better sleep", effects: [{ area: "sleep", weight: 6 }] },
      { value: "focus", label: "Focus", summary: "focus", effects: [{ area: "focus", weight: 6 }] },
      { value: "skin", label: "Skin, hair & nails", summary: "skin, hair and nails", effects: [{ area: "skin", weight: 6 }] },
      { value: "fitness", label: "Fitness & recovery", summary: "fitness and recovery", effects: [{ area: "fitness", weight: 6 }] },
      { value: "ageing", label: "Healthy ageing", summary: "healthy ageing", effects: [{ area: "ageing", weight: 6 }] },
      { value: "liver", label: "Liver support", summary: "liver support", effects: [{ area: "liver", weight: 6 }] },
      { value: "nutrients", label: "Filling nutrient gaps", summary: "filling nutrient gaps", effects: [{ area: "nutrients", weight: 6 }] },
      { value: "heart", label: "Heart health", summary: "heart health", effects: [{ area: "heart", weight: 6 }] },
      { value: "bones", label: "Bones & joints", summary: "bones and joints", effects: [{ area: "bones", weight: 6 }] },
      { value: "men", label: "Men's wellness", summary: "men's wellness", effects: [{ area: "men", weight: 6 }] },
      { value: "women", label: "Women's wellness", summary: "women's wellness", effects: [{ area: "women", weight: 6 }] },
      { value: "weight", label: "Weight management", summary: "managing your weight", effects: [{ area: "weight", weight: 6 }] },
      { value: "sugar", label: "Blood sugar balance", summary: "blood sugar balance", effects: [{ area: "sugar", weight: 6 }] },
      { value: "other", label: "Something else", info: "Tell us in your own words on the next screen.", summary: "something else" },
    ],
  },
  {
    key: "priorities_other",
    block: "about",
    order: 9,
    type: "text",
    tier: "core",
    showIf: { answer: "priorities", in: ["other"] },
    prompt: "What else would you like help with, {name}?",
    helper: "A few words is enough — for example \"more stamina for running\" or \"less hair fall\".",
    placeholder: "In your own words",
    maxLength: 120,
    why: "We match it to the closest topics we cover, so your report includes foods, habits and supplements for it.",
    summaryTemplate: "You'd also like help with: {answer}.",
    // Words → the closest focus area; nothing recognised → everyday nutrition.
    keywordEffects: [
      { words: ["energy", "tired", "fatigue", "stamina", "lazy", "exhausted", "weak"], effects: [{ area: "energy", weight: 6 }] },
      { words: ["gut", "digest", "bloat", "gas", "acidity", "constipat", "stomach", "bowel"], effects: [{ area: "gut", weight: 6 }] },
      { words: ["immun", "cold", "cough", "ill", "sick", "infection", "flu"], effects: [{ area: "immunity", weight: 6 }] },
      { words: ["stress", "anxi", "tension", "calm", "mood", "worry"], effects: [{ area: "stress", weight: 6 }] },
      { words: ["sleep", "insomnia", "rest"], effects: [{ area: "sleep", weight: 6 }] },
      { words: ["focus", "memory", "concentrat", "brain", "fog", "study", "exam"], effects: [{ area: "focus", weight: 6 }] },
      { words: ["skin", "hair", "nail", "acne", "glow", "pigment", "dandruff"], effects: [{ area: "skin", weight: 6 }] },
      { words: ["gym", "workout", "muscle", "recovery", "running", "run", "sport", "fitness", "strength"], effects: [{ area: "fitness", weight: 6 }] },
      { words: ["ageing", "aging", "age", "longevity", "wrinkle", "old"], effects: [{ area: "ageing", weight: 6 }] },
      { words: ["liver", "detox", "alcohol", "fatty"], effects: [{ area: "liver", weight: 6 }] },
      { words: ["heart", "cholesterol", "bp", "pressure", "cardio"], effects: [{ area: "heart", weight: 6 }] },
      { words: ["bone", "joint", "knee", "back pain", "calcium", "arthritis", "stiff"], effects: [{ area: "bones", weight: 6 }] },
      { words: ["testosterone", "libido", "men", "male", "beard"], effects: [{ area: "men", weight: 6 }] },
      { words: ["period", "pcos", "pcod", "menopause", "hormone", "women", "female", "cramps"], effects: [{ area: "women", weight: 6 }] },
      { words: ["weight", "fat", "belly", "slim", "obes", "lose", "gain"], effects: [{ area: "weight", weight: 6 }] },
      { words: ["sugar", "diabet", "glucose", "insulin", "craving"], effects: [{ area: "sugar", weight: 6 }] },
      { words: [], effects: [{ area: "nutrients", weight: 6 }] },
    ],
  },
];

// ─── C · Your priorities ────────────────────────────────────────────────────

/** Area names as on the priorities card. */
const AREA_LABEL: Record<string, string> = Object.fromEntries(
  (about.find((q) => q.key === "priorities")?.options ?? []).filter((o) => o.value !== "other").map((o) => [o.value, o.label]),
);
const AREA_ORDER = Object.keys(AREA_LABEL);

const CONCERN_PROMPT: Record<string, string> = {
  energy: "{name}, what's your energy like?",
  gut: "What bothers you most about your gut?",
  immunity: "What's your main immunity concern?",
  stress: "How does stress show up for you?",
  sleep: "What's the main problem with your sleep?",
  focus: "What would you most like to improve about your focus?",
  skin: "What would you like to improve about your skin, hair or nails?",
  fitness: "What's your main fitness goal right now?",
  ageing: "What matters most to you about ageing well?",
  liver: "What best describes your liver-health concern?",
  nutrients: "Which best describes your eating?",
  heart: "What's your main heart-health concern?",
  bones: "What's your main bone or joint concern?",
  men: "What matters most for your wellness?",
  women: "What would you like help with?",
  weight: "What makes managing your weight hard?",
  sugar: "What's your main blood-sugar concern?",
};

/** "What exactly?" — the concern(s) that sections 2–4 of the report are built from. */
function concernQuestion(area: string, order: number): Question {
  const label = AREA_LABEL[area];
  return {
    key: `concern_${area}`,
    block: "feel",
    order,
    type: "multi",
    tier: "core",
    tag: `Your priority · ${label}`,
    maxSelect: 2,
    scoreTop: 2,
    showIf: chosen([area]),
    prompt: CONCERN_PROMPT[area] ?? `What would you most like to improve about your ${label.toLowerCase()}?`,
    helper: "Pick up to 2 — the ones that matter most to you.",
    why: "So your report gives foods, habits, supplements and COMPLETE+ ingredients for exactly this — not general tips.",
    summaryTemplate: `For ${label.toLowerCase()}, you'd like help with {answer}.`,
    options: concernsFor(area).map((c) => ({
      value: c.key,
      label: c.label,
      summary: c.title.toLowerCase(),
      reason: `You'd like help with ${c.title.toLowerCase()}`,
      effects: [{ area, weight: 4 }],
    })),
  };
}

/** The follow-up for one picked concern ("When does the bloating happen?") — makes sections 2–3 specific. */
function detailQuestion(c: Concern, order: number): Question {
  const d = c.detail!;
  return {
    key: `detail_${c.key}`,
    block: "feel",
    order,
    type: "single",
    tier: "core",
    tag: `Your priority · ${c.title}`,
    showIf: { answer: `concern_${c.area}`, in: [c.key] },
    prompt: d.prompt,
    why: "So the foods, habits and supplements in your report fit how this affects you.",
    summaryTemplate: `${c.title}: {answer}.`,
    options: d.options.map((o) => ({ value: o.value, label: o.label, summary: o.summary })),
  };
}

const sleepHours: Question = {
    key: "sleep_hours",
    block: "lifestyle",
    order: 5,
    tier: "core",
    tag: "Health score · Sleep",
    type: "single",
    prompt: "How many hours do you usually sleep at night?",
    why: "Sleep length is one of the two things your sleep score is based on.",
    summaryTemplate: "You usually sleep {answer} a night.",
    options: [
      { value: "lt5", label: "Under 5 hours", summary: "under 5 hours" },
      { value: "5_6", label: "5–6 hours", summary: "5–6 hours" },
      { value: "6_7", label: "6–7 hours", summary: "6–7 hours" },
      { value: "7_8", label: "7–8 hours", summary: "7–8 hours" },
      { value: "8p", label: "More than 8 hours", summary: "more than 8 hours" },
    ],
};

const stressLevel: Question = {
    key: "stress_level",
    block: "lifestyle",
    order: 7,
    tier: "core",
    tag: "Health score · Stress",
    type: "single",
    prompt: "How would you rate your stress lately?",
    why: "This sets your stress score.",
    summaryTemplate: "Your stress lately is {answer}.",
    options: [
      { value: "low", label: "Low — I feel calm most days", summary: "low" },
      { value: "moderate", label: "Moderate — stressful at times", summary: "moderate" },
      { value: "high", label: "High — often stressed", summary: "high" },
      { value: "very", label: "Very high — hard to switch off", summary: "very high" },
    ],
};

const exercise: Question = {
    key: "exercise",
    block: "lifestyle",
    order: 8,
    tier: "core",
    tag: "Health score · Activity",
    type: "single",
    prompt: "On how many days a week do you exercise for 30 minutes or more?",
    helper: "Brisk walking, yoga, sport or gym all count.",
    why: "This sets your activity score.",
    summaryTemplate: "You exercise {answer}.",
    options: [
      { value: "0", label: "Rarely or never", summary: "rarely" },
      { value: "1_2", label: "1–2 days", summary: "1–2 days a week" },
      { value: "3_4", label: "3–4 days", summary: "3–4 days a week" },
      { value: "5p", label: "5 or more days", summary: "5 or more days a week" },
    ],
};

const colds: Question = {
    key: "colds",
    block: "lifestyle",
    order: 10,
    tier: "core",
    tag: "Health score · Immunity",
    type: "single",
    prompt: "How many colds or infections do you usually get in a year?",
    why: "This sets your immunity score.",
    summaryTemplate: "You get {answer} colds or infections a year.",
    options: [
      { value: "0_1", label: "0–1", summary: "0–1" },
      { value: "2_3", label: "2–3", summary: "2–3" },
      { value: "4p", label: "4 or more", summary: "4 or more" },
    ],
};

const priorityQuestions: Question[] = [
  ...AREA_ORDER.map((a, i) => concernQuestion(a, i * 10 + 1)),
  // Gut: how often — sets the digestion score for people who chose gut health.
  {
    key: "gut_freq",
    block: "feel",
    order: AREA_ORDER.indexOf("gut") * 10 + 8,
    type: "single",
    tier: "core",
    tag: "Your priority · Gut health",
    showIf: chosen(["gut"]),
    prompt: "How often does this bother you?",
    why: "This sets your digestion score, and tells us how much to focus your gut advice.",
    summaryTemplate: "Your gut troubles happen {answer}.",
    options: [
      { value: "daily", label: "Most days", summary: "most days" },
      { value: "weekly", label: "A few times a week", summary: "a few times a week" },
      { value: "occasional", label: "Now and then", summary: "now and then" },
    ],
  },
  ...AREA_ORDER.flatMap((a, i) => concernsFor(a).filter((c) => c.detail).map((c, j) => detailQuestion(c, i * 10 + 2 + j))),
];

// ─── B · Health score ───────────────────────────────────────────────────────

const healthScore: Question[] = [
  {
    key: "diet",
    block: "lifestyle",
    order: 1,
    tag: "Health score · Nutrition",
    type: "single",
    tier: "core",
    prompt: "How do you usually eat?",
    why: "Some nutrients — like B12, iron and vitamin D — are harder to get from certain diets.",
    summaryTemplate: "You follow {answer}.",
    options: [
      { value: "veg", label: "Vegetarian", summary: "a vegetarian diet", reason: "Your vegetarian diet can make B12 and iron harder to get", effects: [{ area: "nutrients", weight: 3 }, { area: "energy", weight: 1 }], insight: "Did you know? Vitamin B12 comes almost only from animal foods, so vegetarians often run low. One serve of COMPLETE+ has 2.2 mcg — 100% of India's daily requirement." },
      { value: "eggetarian", label: "Eggetarian", info: "Vegetarian plus eggs.", summary: "an eggetarian diet", reason: "Your mostly vegetarian diet can leave gaps in B12 and iron", effects: [{ area: "nutrients", weight: 2 }] },
      { value: "vegan", label: "Vegan", info: "No animal products, including dairy.", summary: "a vegan diet", reason: "Your vegan diet makes B12, iron and vitamin D harder to get", effects: [{ area: "nutrients", weight: 5 }, { area: "energy", weight: 1 }], insight: "Did you know? On a vegan diet, B12 and vitamin D are the two nutrients most worth watching. One serve covers 100% of India's daily need for both." },
      { value: "jain", label: "Jain", info: "Vegetarian without root vegetables.", summary: "a Jain diet", reason: "Your Jain diet can make B12 and iron harder to get", effects: [{ area: "nutrients", weight: 3 }, { area: "energy", weight: 1 }], insight: "Did you know? Vitamin B12 comes almost only from animal foods. One serve of COMPLETE+ has 100% of India's daily B12 requirement." },
      { value: "nonveg", label: "Non-vegetarian", summary: "a non-vegetarian diet" },
    ],
  },
  {
    key: "protein_meals",
    block: "lifestyle",
    order: 2,
    type: "single",
    tier: "core",
    tag: "Health score · Nutrition",
    prompt: "How many of your meals include a good protein source?",
    helper: "Dal, rajma, chana, sprouts, paneer, curd, soy, eggs, chicken or fish all count.",
    why: "Protein is part of your nutrition score, and it shapes the food and BMI advice in your report.",
    summaryTemplate: "{answer}.",
    options: [
      { value: "every", label: "Every meal", summary: "You get protein at every meal" },
      { value: "most", label: "Most meals (2 a day)", summary: "You get protein at most meals" },
      { value: "one", label: "About one meal a day", summary: "You get protein at about one meal a day", reason: "Only about one of your meals has protein", effects: [{ area: "nutrients", weight: 2 }, { area: "fitness", weight: 1 }] },
      { value: "rarely", label: "Rarely", summary: "You rarely get protein in your meals", reason: "Your meals rarely include protein", effects: [{ area: "nutrients", weight: 3 }, { area: "fitness", weight: 2 }, { area: "energy", weight: 1 }] },
    ],
  },
  {
    key: "fruit_veg",
    block: "lifestyle",
    order: 3,
    type: "single",
    tier: "core",
    tag: "Health score · Nutrition",
    prompt: "How many servings of fruit and vegetables do you eat on a typical day?",
    helper: "One serving = a katori of sabzi, a bowl of salad or one whole fruit.",
    why: "This is part of your nutrition score.",
    summaryTemplate: "You eat {answer} of fruit and vegetables a day.",
    options: [
      { value: "0_1", label: "0–1 servings", summary: "0–1 servings" },
      { value: "2_3", label: "2–3 servings", summary: "2–3 servings" },
      { value: "4p", label: "4 or more", summary: "4 or more servings" },
    ],
  },
  {
    key: "water",
    block: "lifestyle",
    order: 4,
    type: "single",
    tier: "core",
    tag: "Health score · Nutrition",
    prompt: "How much water do you drink in a day?",
    helper: "Roughly — one glass is about 250 ml.",
    why: "Hydration is part of your nutrition score.",
    summaryTemplate: "You drink {answer} of water a day.",
    options: [
      { value: "lt1", label: "Under 1 litre (under 4 glasses)", summary: "under 1 litre" },
      { value: "1_2", label: "1–2 litres (4–8 glasses)", summary: "1–2 litres" },
      { value: "2_3", label: "2–3 litres (8–12 glasses)", summary: "2–3 litres" },
      { value: "3p", label: "More than 3 litres", summary: "more than 3 litres" },
    ],
  },
  sleepHours,
  {
    key: "sleep_quality",
    block: "lifestyle",
    order: 6,
    type: "single",
    tier: "core",
    tag: "Health score · Sleep",
    showIf: notChosen(["sleep"]),
    prompt: "And how well do you sleep?",
    why: "Sleep quality is the other half of your sleep score.",
    summaryTemplate: "{answer}.",
    options: [
      { value: "well", label: "I sleep well most nights", summary: "You sleep well most nights" },
      { value: "falling", label: "I take long to fall asleep", summary: "You take long to fall asleep" },
      { value: "waking", label: "I wake up during the night", summary: "You wake up during the night" },
      { value: "tired", label: "I wake up tired", summary: "You wake up tired" },
    ],
  },
  stressLevel,
  exercise,
  {
    key: "digestion",
    block: "lifestyle",
    order: 9,
    type: "single",
    tier: "core",
    tag: "Health score · Digestion",
    showIf: notChosen(["gut"]),
    prompt: "How's your digestion most days?",
    why: "This sets your digestion score.",
    summaryTemplate: "Your digestion is {answer}.",
    options: [
      { value: "good", label: "Comfortable and regular", summary: "comfortable and regular" },
      { value: "sometimes", label: "Sometimes off", summary: "sometimes off" },
      { value: "often", label: "Often bloated, acidic or irregular", summary: "often bloated, acidic or irregular" },
    ],
  },
  colds,
  {
    key: "smoke",
    screen: "habits",
    block: "lifestyle",
    order: 20,
    tag: "Health score · Habits",
    type: "single",
    tier: "core",
    prompt: "Do you smoke or use tobacco?",
    why: "Smoking affects your overall health score and raises your need for antioxidants like vitamin C.",
    summaryTemplate: "{answer}.",
    options: [
      { value: "yes", label: "Yes", summary: "You smoke or use tobacco", reason: "You smoke or use tobacco, which raises your need for antioxidants", effects: [{ area: "ageing", weight: 3 }, { area: "immunity", weight: 1 }] },
      { value: "no", label: "No", summary: null },
    ],
  },
  {
    key: "alcohol",
    screen: "habits",
    block: "lifestyle",
    order: 21,
    tag: "Health score · Habits",
    type: "single",
    tier: "core",
    prompt: "How often do you drink alcohol?",
    why: "Alcohol affects sleep, energy and your liver, so it counts toward your overall health score.",
    summaryTemplate: "You drink alcohol {answer}.",
    options: [
      { value: "never", label: "Never", summary: null },
      { value: "occasionally", label: "Occasionally", summary: "occasionally" },
      { value: "weekly", label: "Every week", summary: "every week", reason: "You drink alcohol every week", effects: [{ area: "liver", weight: 3 }] },
      { value: "most", label: "Most days", summary: "most days", reason: "You drink alcohol most days", effects: [{ area: "liver", weight: 5 }, { area: "nutrients", weight: 1 }] },
    ],
  },
];

// ─── D · Safety ─────────────────────────────────────────────────────────────

const safety: Question[] = [
  {
    key: "health_gate",
    block: "safety",
    order: 1,
    type: "single",
    tier: "core",
    prompt: "Last step, {name} — your health (about 30 seconds). Do you have any ongoing health conditions, or take medicine regularly?",
    why: "Some ingredients can interact with certain conditions or medicines. We'll flag anything you should check with your doctor.",
    summaryTemplate: "{answer}.",
    options: [
      { value: "yes", label: "Yes", summary: "You have a health condition or take regular medicine" },
      { value: "no", label: "No", summary: null },
      { value: "pns", label: "Prefer not to say", flags: ["undisclosed"], summary: null },
    ],
  },
  {
    key: "conditions",
    block: "safety",
    order: 2,
    type: "multi",
    tier: "core",
    prompt: "Which of these apply to you?",
    helper: "Pick all that apply.",
    why: "We use this only to check ingredient safety for you.",
    showIf: { answer: "health_gate", in: ["yes"] },
    options: [
      { value: "thyroid", label: "Thyroid condition", flags: ["cond_thyroid"] },
      { value: "diabetes", label: "Diabetes or high blood sugar", flags: ["cond_diabetes"] },
      { value: "bp", label: "High or low blood pressure", flags: ["cond_bp"] },
      { value: "heart", label: "Heart condition", flags: ["cond_heart"] },
      { value: "liver", label: "Liver condition", flags: ["cond_liver"] },
      { value: "kidney", label: "Kidney condition", flags: ["cond_kidney"] },
      { value: "autoimmune", label: "Autoimmune condition", flags: ["cond_autoimmune"] },
      { value: "bleeding", label: "Bleeding or clotting disorder", flags: ["cond_bleeding"] },
      { value: "iron", label: "Iron overload (haemochromatosis)", flags: ["cond_iron"] },
      { value: "gi", label: "Digestive condition (IBS, IBD, coeliac)", flags: ["cond_gi"] },
      { value: "other", label: "Something else", flags: ["cond_other"] },
      none(),
    ],
  },
  {
    key: "medications",
    block: "safety",
    order: 3,
    type: "multi",
    tier: "core",
    prompt: "Do you take any of these medicines?",
    helper: "Pick all that apply.",
    why: "Some herbs and nutrients can interact with medicines. If yours isn't listed, choose “Another prescription medicine”.",
    showIf: { answer: "health_gate", in: ["yes"] },
    options: [
      { value: "thyroid", label: "Thyroid medicine", flags: ["med_thyroid"] },
      { value: "anticoag", label: "Blood thinners", info: "e.g. warfarin, aspirin therapy, clopidogrel.", flags: ["med_anticoag"] },
      { value: "diabetes", label: "Diabetes medicine or insulin", flags: ["med_diabetes"] },
      { value: "bp", label: "Blood pressure medicine", flags: ["med_bp"] },
      { value: "sedative", label: "Sleep, anxiety or antidepressant medicine", flags: ["med_sedative"] },
      { value: "immuno", label: "Immunosuppressants or steroids", flags: ["med_immuno"] },
      { value: "cancer", label: "Cancer treatment", flags: ["med_cancer"] },
      { value: "other", label: "Another prescription medicine", flags: ["med_other"] },
      none("None of these"),
    ],
  },
  {
    key: "surgery",
    block: "safety",
    order: 4,
    type: "single",
    tier: "core",
    prompt: "Do you have surgery planned in the next 2 weeks?",
    why: "Some ingredients can affect bleeding, so they're usually paused before surgery.",
    showIf: { answer: "health_gate", in: ["yes"] },
    options: [
      { value: "yes", label: "Yes", flags: ["surgery"] },
      { value: "no", label: "No" },
    ],
  },
  {
    key: "supplements",
    block: "safety",
    order: 5,
    type: "multi",
    tier: "core",
    prompt: "Do you already take any supplements?",
    helper: "Pick all that apply.",
    why: "So you don't double up — some nutrients (like iron and vitamin D) shouldn't be taken in high amounts from several products.",
    summaryTemplate: "You already take {answer}.",
    options: [
      { value: "multi", label: "A multivitamin", summary: "a multivitamin", flags: ["supp_multi"] },
      { value: "vitd", label: "Vitamin D", summary: "vitamin D", flags: ["supp_vitd"] },
      { value: "b12", label: "Vitamin B12", summary: "vitamin B12", flags: ["supp_b12"] },
      { value: "iron", label: "Iron", summary: "iron", flags: ["supp_iron"] },
      { value: "calcium", label: "Calcium", summary: "calcium", flags: ["supp_calcium"] },
      { value: "omega3", label: "Omega-3 / fish oil", summary: "omega-3" },
      { value: "protein", label: "Protein powder", summary: "protein powder" },
      { value: "herbal", label: "Herbal / Ayurvedic", summary: "herbal or Ayurvedic supplements", flags: ["supp_herbal"] },
      none("None"),
    ],
  },
  {
    key: "allergies",
    block: "safety",
    order: 6,
    type: "single",
    tier: "core",
    prompt: "Last one — do you have any food allergies?",
    why: "We'll point you to the full ingredient list so you can check.",
    options: [
      { value: "yes", label: "Yes", flags: ["allergy"] },
      { value: "no", label: "No" },
    ],
  },
];

export const QUESTIONS: Question[] = [...about, ...priorityQuestions, ...healthScore, ...safety];
