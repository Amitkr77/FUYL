/**
 * Concern library — the heart of the summary report.
 *
 * Each focus area has a short list of specific concerns (e.g. Gut Health →
 * "Not going regularly"). The person picks theirs in the assessment, and the
 * report's sections 2–4 come straight from here:
 *   2. foods + habits that help with that concern
 *   3. supplements people commonly use for it, with an evidence level
 *   4. the COMPLETE+ ingredients that address it (their "why" text is the
 *      claim-safe copy already reviewed on the focus area — never new claims)
 *
 * DRAFT CONTENT — supplement evidence levels and notes were drafted from
 * published reviews and must be checked by the nutritionist before going
 * live. Generic supplement names only: no brands, prices or comparisons.
 *
 * Evidence levels (for the concern named, in generally healthy adults):
 *   strong   — consistent results from several good human trials / reviews
 *   moderate — some good trials, but mixed, small or limited to some groups
 *   weak     — little or low-quality human evidence, or mostly traditional use
 */

import type { Concern, ConcernSupplement, DietFood, Evidence } from "@/engine";
import { CONCERN_DETAILS } from "./concernDetails";

const s = (name: string, evidence: Evidence, note: string): ConcernSupplement => ({ name, evidence, note });
/** A food tip with diet versions (see DietFood): noMeat, noEgg, noDairy (vegan), noRoots (Jain); null drops it. */
const d = (text: string, v: Omit<Exclude<DietFood, string>, "text">): DietFood => ({ text, ...v });

export const concerns: Concern[] = [
  // ── Energy ──────────────────────────────────────────────────────────────
  {
    key: "energy_tired",
    area: "energy",
    label: "Tired most of the day",
    title: "All-day tiredness",
    foods: ["Iron-rich foods: dal, rajma, chana, leafy greens (with lemon or amla)", d("B12 sources: milk, curd, paneer, eggs or fortified foods", { noEgg: "B12 sources: milk, curd, paneer or fortified foods", noDairy: "B12 sources: fortified plant milks and cereals — on a vegan diet a B12 supplement is usually needed" }), "Whole grains like millets, oats and brown rice for steady fuel"],
    habits: ["Keep a fixed sleep and wake time, even on weekends", "Get 15–20 minutes of morning daylight", "Drink 2–3 litres of water through the day"],
    supplements: [
      s("Vitamin B12", "strong", "Clearly helps tiredness when B12 is low (common in vegetarians); little effect if your level is already normal — a blood test tells you."),
      s("Iron", "strong", "Works well for tiredness caused by low iron, but should be taken only after a blood test — too much iron is harmful and it often upsets the stomach."),
      s("Ashwagandha", "moderate", "Several trials show less fatigue and stress over 8 weeks; not for pregnancy or thyroid conditions without a doctor."),
      s("Coenzyme Q10", "weak", "Popular for energy, but trials in healthy people show little benefit."),
    ],
    ingredients: ["vitamin-b12", "iron", "vitamin-b3", "vitamin-b1", "magnesium"],
    doctorNote: "If you're tired most days for more than a few weeks, ask your doctor about a blood test (haemoglobin, B12, vitamin D, thyroid).",
  },
  {
    key: "energy_slump",
    area: "energy",
    label: "A slump in the afternoon",
    title: "Afternoon energy slump",
    foods: [d("Protein at lunch: dal, paneer, eggs, curd or sprouts", { noEgg: "Protein at lunch: dal, paneer, curd or sprouts", noDairy: "Protein at lunch: dal, tofu, soy chunks or sprouts" }), "Swap refined snacks for roasted chana, nuts or fruit", "Smaller lunches with plenty of vegetables"],
    habits: ["Take a 10-minute walk after lunch", "Keep tea or coffee before 3 pm", "Drink a glass of water when the slump starts — mild dehydration feels like tiredness"],
    supplements: [
      s("Caffeine (tea/coffee)", "strong", "Reliably improves alertness for a few hours; late-day cups can harm sleep and deepen the next day's slump."),
      s("B-complex vitamins", "weak", "Needed to turn food into energy, but extra B vitamins only help if your diet is short of them."),
      s("Rhodiola", "weak", "Some small trials for mental fatigue; results are mixed."),
    ],
    ingredients: ["vitamin-b3", "vitamin-b5", "vitamin-b1", "vitamin-b2", "magnesium"],
  },
  {
    key: "energy_stamina",
    area: "energy",
    label: "Low stamina when I'm active",
    title: "Stamina",
    foods: [d("Beetroot, spinach and other nitrate-rich vegetables", { noRoots: "Spinach, methi and other leafy, nitrate-rich vegetables" }), d("A carb-and-protein snack 1–2 hours before activity (banana with curd, poha with peanuts)", { noDairy: "A carb-and-protein snack 1–2 hours before activity (banana with peanut butter, poha with peanuts)" }), "Iron and B12 sources if you're often breathless"],
    habits: ["Build activity up gradually — about 10% more each week", "Warm up for 5–10 minutes", "Sleep 7–8 hours; stamina drops quickly with short sleep"],
    supplements: [
      s("Beetroot juice / dietary nitrate", "moderate", "Shown to improve endurance in several trials, mostly in recreational athletes; can turn urine pink."),
      s("Caffeine", "strong", "Improves endurance performance in many trials; avoid late in the day."),
      s("Iron", "strong", "Restores stamina when iron is low — check with a blood test before taking."),
    ],
    ingredients: ["beetroot", "iron", "vitamin-b12", "magnesium", "moringa"],
    doctorNote: "Breathlessness, chest discomfort or dizziness during activity needs a doctor's check.",
  },

  // ── Gut ─────────────────────────────────────────────────────────────────
  {
    key: "gut_regular",
    area: "gut",
    label: "Not going regularly",
    title: "Regular digestion",
    foods: ["Fibre-rich foods: oats, millets, whole wheat, rajma, chana", "Fruits like papaya, guava, pear and soaked prunes or figs", "Plenty of vegetables at lunch and dinner"],
    habits: ["Drink 2.5–3 litres of water a day, especially as you add fibre", "Try a fixed morning routine — a warm drink, then time for the toilet", "Walk for 10–15 minutes after meals"],
    supplements: [
      s("Isabgol (psyllium husk)", "strong", "Very popular and well-proven for regularity; needs lots of water, and the chalky texture is hard for some people."),
      s("Probiotics", "moderate", "Some strains help stool frequency, but results depend on the strain."),
      s("Triphala", "weak", "Widely used in Ayurveda; only small human studies so far."),
      s("PHGG (partially hydrolysed guar gum)", "moderate", "A gentle, low-gas fibre with trial evidence for constipation and IBS."),
    ],
    ingredients: ["phgg", "inulin", "bacillus-coagulans", "fos"],
    doctorNote: "See a doctor for blood in the stool, weight loss without trying, or a lasting change in bowel habits.",
  },
  {
    key: "gut_bloat",
    area: "gut",
    label: "Bloating or gas",
    title: "Bloating and gas",
    foods: [d("Curd, buttermilk or other fermented foods", { noDairy: "Fermented foods like idli, dosa or soy curd" }), d("Ginger, jeera (cumin), ajwain and saunf (fennel) in cooking or after meals", { noRoots: "Dry ginger (sonth), jeera (cumin), ajwain and saunf (fennel) in cooking or after meals" }), "Cooked rather than raw vegetables if raw ones trigger bloating"],
    habits: ["Eat slowly and chew well", "Note your triggers — common ones are rajma, onion, milk or fizzy drinks", "Take a short walk after meals instead of lying down"],
    supplements: [
      s("Peppermint oil capsules", "moderate", "Good evidence for IBS bloating and pain; can make heartburn worse."),
      s("Probiotics", "moderate", "Some strains ease bloating, especially in IBS; it can take 4 weeks to tell."),
      s("Digestive enzymes", "weak", "Lactase clearly helps milk intolerance; general enzyme blends have little evidence."),
      s("Simethicone", "weak", "Commonly used for gas; trials show small or inconsistent benefit."),
    ],
    ingredients: ["bacillus-coagulans", "lactase", "amylase", "protease", "mint"],
  },
  {
    key: "gut_acidity",
    area: "gut",
    label: "Acidity or heartburn",
    title: "Acidity and heartburn",
    foods: ["Smaller, regular meals instead of large late ones", d("Banana, oats, curd and boiled vegetables on bad days", { noDairy: "Banana, oats and boiled vegetables on bad days" }), "Go easy on very spicy, fried and oily food, and on tea/coffee on an empty stomach"],
    habits: ["Finish dinner 2–3 hours before bed", "Raise the head of your bed slightly if heartburn comes at night", "Avoid tight clothing after meals"],
    supplements: [
      s("Deglycyrrhizinated liquorice (DGL)", "weak", "Traditionally used for heartburn; little trial evidence."),
      s("Ginger", "weak", "Helps nausea; evidence for acidity is limited, and large amounts can worsen heartburn."),
      s("Melatonin", "weak", "A few small studies for reflux; not a standard treatment."),
    ],
    ingredients: ["amylase", "protease", "lipase", "bacillus-coagulans"],
    doctorNote: "Heartburn more than twice a week, trouble swallowing or black stools need a doctor's check.",
  },
  {
    key: "gut_antibiotic",
    area: "gut",
    label: "Gut feels off after antibiotics",
    title: "Gut balance after antibiotics",
    foods: [d("Curd, buttermilk and other fermented foods every day", { noDairy: "Fermented foods every day: idli, dosa or soy curd" }), d("Prebiotic foods: banana, onion, garlic, oats", { noRoots: "Prebiotic foods: banana, oats, barley" }), "Plenty of water and simple home-cooked meals"],
    habits: ["Finish the antibiotic course your doctor prescribed", "Reintroduce high-fibre foods gradually", "Keep meals regular while your gut settles"],
    supplements: [
      s("Probiotics", "moderate", "Good reviews show fewer antibiotic-related loose stools when taken alongside the course; take them a few hours apart from the antibiotic."),
      s("Prebiotic fibre (inulin, FOS)", "weak", "Feeds good bacteria; direct evidence after antibiotics is limited and it can cause gas at first."),
    ],
    ingredients: ["bacillus-coagulans", "inulin", "fos", "phgg"],
  },

  // ── Immunity ───────────────────────────────────────────────────────────
  {
    key: "imm_colds",
    area: "immunity",
    label: "I catch colds often",
    title: "Frequent colds",
    foods: ["Vitamin C foods: amla, guava, oranges, lemon", "Zinc sources: pumpkin seeds, chana, dals, nuts", d("Curd or other fermented foods", { noDairy: "Idli, dosa or other fermented foods" })],
    habits: ["Wash hands often, especially before eating", "Sleep 7–8 hours — short sleep raises cold risk", "Get some daily sunlight for vitamin D"],
    supplements: [
      s("Vitamin C", "moderate", "Doesn't prevent most colds, but regular use slightly shortens them."),
      s("Zinc lozenges", "moderate", "Can shorten a cold if started within a day of symptoms; may leave a metallic taste or nausea."),
      s("Vitamin D", "moderate", "Lowers the risk of chest infections mainly in people who are low in it."),
      s("Echinacea", "weak", "Mixed results; products vary a lot."),
    ],
    ingredients: ["vitamin-c", "zinc", "vitamin-d3", "amla", "selenium"],
  },
  {
    key: "imm_recovery",
    area: "immunity",
    label: "I'm slow to recover when I fall ill",
    title: "Recovery from illness",
    foods: [d("Protein at every meal: dal, eggs, paneer, curd", { noEgg: "Protein at every meal: dal, paneer, curd", noDairy: "Protein at every meal: dal, tofu, soy, chana" }), "Warm soups, khichdi and plenty of fluids when unwell", "Colourful fruits and vegetables daily"],
    habits: ["Rest properly while ill instead of pushing through", "Return to exercise gradually", "Keep a regular sleep routine"],
    supplements: [
      s("Vitamin D", "moderate", "Supports immune health in people who are low — common in India; a blood test helps."),
      s("Zinc", "moderate", "Supports immune function; long-term high doses can lower copper levels."),
      s("Elderberry", "weak", "Popular for colds and flu; only a few small trials."),
    ],
    ingredients: ["vitamin-d3", "zinc", "vitamin-c", "vitamin-a", "amla"],
    doctorNote: "Infections that keep coming back or take weeks to clear are worth discussing with your doctor.",
  },
  {
    key: "imm_general",
    area: "immunity",
    label: "I want to stay well through the seasons",
    title: "Everyday immune support",
    foods: ["Amla, citrus and guava for vitamin C", d("Tulsi, ginger and turmeric in daily cooking", { noRoots: "Tulsi, dry ginger (sonth) and turmeric in daily cooking" }), "A mix of colourful vegetables and seeds"],
    habits: ["Stay active most days", "Manage stress — long-term stress weakens immunity", "Keep vaccinations up to date"],
    supplements: [
      s("Vitamin C", "moderate", "Supports normal immune function; extra amounts mainly help people who don't get enough from food."),
      s("Vitamin D", "moderate", "Most useful if your level is low."),
      s("Giloy", "weak", "Traditional immunity herb with little human trial evidence; there are reports of liver injury with heavy use."),
    ],
    ingredients: ["vitamin-c", "zinc", "vitamin-d3", "amla", "giloy"],
  },

  // ── Stress ──────────────────────────────────────────────────────────────
  {
    key: "stress_anxious",
    area: "stress",
    label: "Feeling anxious or on edge",
    title: "Feeling anxious or on edge",
    foods: ["Magnesium foods: nuts, seeds, leafy greens, whole grains", "Regular meals to avoid blood-sugar dips that feel like anxiety", "Less caffeine, especially after noon"],
    habits: ["Try 5 minutes of slow breathing (breathe out longer than in) twice a day", "A daily 20–30 minute walk", "Limit news and screens in the hour before bed"],
    supplements: [
      s("Ashwagandha", "moderate", "Several trials show lower stress and anxiety scores over 6–8 weeks; avoid in pregnancy and check first with thyroid conditions."),
      s("L-theanine", "weak", "Found in tea; small trials suggest calmer focus."),
      s("Magnesium", "weak", "May help people who are low in magnesium; can loosen stools."),
      s("Chamomile", "weak", "A gentle traditional option with a few small trials."),
    ],
    ingredients: ["ashwagandha", "tulsi", "magnesium", "vitamin-b6"],
    doctorNote: "If anxiety is affecting daily life, work or sleep for weeks, please talk to a doctor or counsellor.",
  },
  {
    key: "stress_burnout",
    area: "stress",
    label: "Overwhelmed or burnt out",
    title: "Overwhelm and burnout",
    foods: ["Balanced meals with protein and complex carbs — don't skip meals", "Fruits and vegetables for B vitamins and vitamin C", "Keep tea/coffee to 2–3 cups a day"],
    habits: ["Protect 7–8 hours of sleep", "Take short breaks every 90 minutes of work", "Plan one restful activity each day you look forward to"],
    supplements: [
      s("Ashwagandha", "moderate", "Studied for stress and fatigue with positive results over 8 weeks."),
      s("Rhodiola", "weak", "Some trials for stress-related fatigue; evidence is mixed."),
      s("B-complex vitamins", "weak", "Small benefit for stress mainly in people with poor diets."),
    ],
    ingredients: ["ashwagandha", "tulsi", "vitamin-b5", "vitamin-b6", "magnesium"],
  },
  {
    key: "stress_mood",
    area: "stress",
    label: "Low mood or irritability",
    title: "Mood",
    foods: [d("Omega-3 sources: walnuts, flaxseed, fish if you eat it", { noMeat: "Omega-3 sources: walnuts, flaxseed, chia seeds" }), "Whole grains, pulses and leafy greens for folate and B vitamins", "Regular meals — hunger makes irritability worse"],
    habits: ["Get outdoors in daylight each morning", "Move your body daily, even a brisk 20-minute walk", "Stay in touch with people you trust"],
    supplements: [
      s("Saffron", "moderate", "Several small trials show benefit for mild low mood; quality products are costly."),
      s("Omega-3 (EPA-rich fish oil)", "moderate", "Some benefit for low mood alongside usual care; fishy aftertaste is common."),
      s("Vitamin D", "weak", "Linked with mood, but trials of supplements are mixed."),
    ],
    ingredients: ["ashwagandha", "brahmi", "vitamin-b6", "magnesium"],
    doctorNote: "Low mood lasting more than two weeks, or any thoughts of self-harm, needs prompt help from a doctor.",
  },

  // ── Sleep ───────────────────────────────────────────────────────────────
  {
    key: "sleep_onset",
    area: "sleep",
    label: "Trouble falling asleep",
    title: "Falling asleep",
    foods: ["A light dinner 2–3 hours before bed", d("Warm milk or a banana in the evening if it suits you", { noDairy: "A warm plant-milk drink or a banana in the evening if it suits you" }), "No caffeine after 2 pm (tea, coffee, colas, chocolate)"],
    habits: ["Same bedtime and wake time every day", "No screens for 30–60 minutes before bed", "Keep the bedroom dark, cool and quiet"],
    supplements: [
      s("Melatonin", "moderate", "Helps people fall asleep a little faster and with jet lag; best for short-term use at low doses."),
      s("Ashwagandha", "moderate", "Trials show better sleep onset and quality over 6–8 weeks."),
      s("Valerian", "weak", "Popular, but trial results are inconsistent."),
      s("Chamomile tea", "weak", "A calming bedtime ritual with limited evidence."),
    ],
    ingredients: ["ashwagandha", "magnesium", "tart-cherry", "vitamin-b6"],
  },
  {
    key: "sleep_waking",
    area: "sleep",
    label: "Waking up during the night",
    title: "Staying asleep",
    foods: ["Avoid alcohol in the evening — it breaks up sleep later in the night", "Limit fluids in the last hour before bed", "Tart cherries, kiwi or nuts as an evening snack"],
    habits: ["If you're awake for 20 minutes, get up and do something calm until sleepy", "Keep the room cool", "Avoid checking the time or your phone at night"],
    supplements: [
      s("Magnesium", "weak", "Small studies, mostly in older adults; may loosen stools."),
      s("Tart cherry", "weak", "A natural source of melatonin; a few small trials suggest longer sleep."),
      s("Melatonin", "moderate", "Helps sleep timing more than night waking."),
    ],
    ingredients: ["magnesium", "tart-cherry", "ashwagandha", "vitamin-b6"],
    doctorNote: "Loud snoring, gasping at night or heavy daytime sleepiness can mean sleep apnoea — see a doctor.",
  },
  {
    key: "sleep_unrefreshed",
    area: "sleep",
    label: "Waking up tired",
    title: "Waking up refreshed",
    foods: ["Balanced dinner with protein and vegetables", "Iron and B12 foods if tiredness lasts all day", "Avoid heavy, late meals"],
    habits: ["Aim for 7–8 hours — count back from your wake-up time", "Get morning daylight soon after waking", "Exercise during the day, but not in the last 2 hours before bed"],
    supplements: [
      s("Ashwagandha", "moderate", "Trials report better sleep quality and feeling more alert on waking."),
      s("Magnesium", "weak", "May help sleep quality in people who are low."),
    ],
    ingredients: ["ashwagandha", "magnesium", "tart-cherry", "vitamin-b6"],
  },

  // ── Focus ───────────────────────────────────────────────────────────────
  {
    key: "focus_fog",
    area: "focus",
    label: "Brain fog",
    title: "Brain fog",
    foods: ["Regular meals with protein — skipping meals worsens fog", "Berries, leafy greens and nuts", "Water through the day; even mild dehydration dulls thinking"],
    habits: ["Sleep 7–8 hours consistently", "A brisk walk or stretch between long tasks", "Single-task: one thing at a time, phone away"],
    supplements: [
      s("Vitamin B12", "strong", "Fixes fog caused by low B12 (common in vegetarians); no effect if your level is normal."),
      s("Caffeine + L-theanine", "moderate", "Together they improve short-term alertness and focus."),
      s("Omega-3", "weak", "Little benefit for thinking in healthy adults."),
    ],
    ingredients: ["vitamin-b12", "brahmi", "iodine", "vitamin-b5", "blueberry"],
  },
  {
    key: "focus_concentration",
    area: "focus",
    label: "Hard to concentrate",
    title: "Concentration",
    foods: ["A protein-rich breakfast", "Swap sugary snacks for nuts, fruit or roasted chana", "Limit caffeine to the morning and early afternoon"],
    habits: ["Work in 25–45 minute blocks with short breaks", "Keep your phone out of sight while working", "Get outside for some daylight and movement"],
    supplements: [
      s("Bacopa (brahmi)", "moderate", "Trials show benefits for attention and memory after 8–12 weeks; can upset the stomach."),
      s("Caffeine", "strong", "Reliably improves short-term attention; too much causes jitters and poor sleep."),
      s("Ginkgo", "weak", "Little benefit in healthy adults."),
    ],
    ingredients: ["brahmi", "vitamin-b12", "blueberry", "vitamin-b6", "ashwagandha"],
  },
  {
    key: "focus_memory",
    area: "focus",
    label: "Forgetting things more than before",
    title: "Memory",
    foods: ["Berries, leafy greens, nuts and seeds", d("Omega-3 sources: walnuts, flaxseed, fish if you eat it", { noMeat: "Omega-3 sources: walnuts, flaxseed, chia seeds" }), d("B12 and folate foods: dairy, eggs, pulses, greens", { noEgg: "B12 and folate foods: dairy, pulses, greens", noDairy: "Folate foods: pulses and greens, plus B12-fortified foods" })],
    habits: ["Sleep well — memory is stored during sleep", "Learn something new regularly", "Write things down and keep routines"],
    supplements: [
      s("Bacopa (brahmi)", "moderate", "The best-studied herb for memory; benefits appear after 8–12 weeks."),
      s("Vitamin B12", "strong", "Important if you're low; deficiency affects memory."),
      s("Ginkgo", "weak", "Not shown to improve memory in healthy people."),
    ],
    ingredients: ["brahmi", "blueberry", "vitamin-b12", "vitamin-b6", "iodine"],
    doctorNote: "Memory changes that worry you or others around you are worth a doctor's check.",
  },

  // ── Skin, hair & nails ─────────────────────────────────────────────────
  {
    key: "skin_hairfall",
    area: "skin",
    label: "Hair fall",
    title: "Hair fall",
    foods: [d("Protein at every meal: dal, paneer, eggs, curd, soy", { noEgg: "Protein at every meal: dal, paneer, curd, soy", noDairy: "Protein at every meal: dal, tofu, soy, chana" }), "Iron foods with vitamin C: greens and pulses with lemon or amla", "Seeds and nuts for zinc and biotin"],
    habits: ["Be gentle: avoid tight hairstyles and frequent heat styling", "Manage stress — hair fall often follows a stressful period by 2–3 months", "Don't crash diet"],
    supplements: [
      s("Iron", "moderate", "Helps hair fall linked to low iron (common in women); test before taking."),
      s("Vitamin D", "moderate", "Low levels are linked with hair fall; supplements help mainly if you're deficient."),
      s("Biotin", "weak", "Hugely popular, but only helps if you're truly deficient (rare); high doses can distort some blood tests, including thyroid."),
      s("Zinc", "weak", "May help if low; too much can cause hair loss."),
    ],
    ingredients: ["biotin", "zinc", "selenium", "vitamin-c"],
    doctorNote: "Sudden or patchy hair loss, or hair fall with other symptoms, is worth checking with a doctor (thyroid, iron).",
  },
  {
    key: "skin_dull",
    area: "skin",
    label: "Dull or dry skin",
    title: "Dull or dry skin",
    foods: [d("Colourful fruits and vegetables — amla, carrots, tomatoes, papaya", { noRoots: "Colourful fruits and vegetables — amla, tomatoes, papaya, pumpkin" }), d("Healthy fats: nuts, seeds, a little ghee or oil", { noDairy: "Healthy fats: nuts, seeds, a little cold-pressed oil" }), "2–3 litres of water a day"],
    habits: ["Use sunscreen daily, even indoors near windows", "Moisturise straight after bathing", "Sleep 7–8 hours"],
    supplements: [
      s("Collagen peptides", "moderate", "Several trials show better skin hydration and elasticity after 8–12 weeks."),
      s("Omega-3", "weak", "May help dry skin; evidence is limited."),
      s("Vitamin C", "weak", "Needed for collagen; most benefit in people who eat little fruit and veg."),
    ],
    ingredients: ["vitamin-c", "astaxanthin", "vitamin-e", "vitamin-a", "grape-seed"],
  },
  {
    key: "skin_acne",
    area: "skin",
    label: "Breakouts or acne",
    title: "Breakouts",
    foods: ["Fewer sugary drinks, sweets and refined snacks", "Plenty of vegetables, fruits and pulses", d("Notice whether dairy makes your skin worse", { noDairy: null })],
    habits: ["Wash your face twice a day with a gentle cleanser", "Don't pick or squeeze spots", "Change pillowcases often"],
    supplements: [
      s("Zinc", "moderate", "Some trials show fewer spots, though less than standard treatments; can cause nausea."),
      s("Omega-3", "weak", "A few small studies for inflammatory acne."),
      s("Probiotics", "weak", "Early research only; not a proven acne treatment yet."),
    ],
    ingredients: ["zinc", "vitamin-a", "selenium", "vitamin-c"],
    doctorNote: "Painful, cystic or scarring acne needs a dermatologist.",
  },
  {
    key: "skin_nails",
    area: "skin",
    label: "Weak or brittle nails",
    title: "Nails",
    foods: ["Protein foods daily", d("Eggs, nuts, seeds and whole grains for biotin", { noEgg: "Nuts, seeds and whole grains for biotin" }), "Iron-rich foods with vitamin C"],
    habits: ["Wear gloves for washing up and cleaning", "Moisturise nails and cuticles", "Avoid harsh nail polish removers"],
    supplements: [
      s("Biotin", "weak", "Small studies for brittle nails; high doses can distort some blood tests."),
      s("Iron", "moderate", "Helps if brittle nails come from low iron — test first."),
      s("Collagen peptides", "weak", "One or two small trials for nail growth."),
    ],
    ingredients: ["biotin", "zinc", "selenium", "vitamin-c"],
  },

  // ── Fitness ─────────────────────────────────────────────────────────────
  {
    key: "fit_sore",
    area: "fitness",
    label: "Sore muscles after exercise",
    title: "Muscle soreness",
    foods: [d("Protein within a couple of hours of training: curd, paneer, eggs, dal", { noEgg: "Protein within a couple of hours of training: curd, paneer, dal", noDairy: "Protein within a couple of hours of training: tofu, soy, dal" }), "Fruits like cherries, berries and pineapple", "Fluids and a pinch of salt after long sweaty sessions"],
    habits: ["Cool down and stretch for 5–10 minutes", "Increase training load gradually", "Sleep 7–9 hours"],
    supplements: [
      s("Tart cherry", "moderate", "Trials show less soreness and faster strength recovery after hard exercise."),
      s("Protein powder (whey or plant)", "strong", "Helps recovery and muscle repair when your diet is short of protein."),
      s("BCAAs", "weak", "Little benefit if you already eat enough protein."),
    ],
    ingredients: ["tart-cherry", "magnesium", "pineapple", "ashwagandha"],
  },
  {
    key: "fit_endurance",
    area: "fitness",
    label: "Low endurance",
    title: "Endurance",
    foods: [d("Beetroot, spinach and other nitrate-rich vegetables", { noRoots: "Spinach, methi and other leafy, nitrate-rich vegetables" }), "Carbs before long sessions: banana, poha, oats", "Iron and B12 foods"],
    habits: ["Add one longer, easy session a week", "Mix steady cardio with short intervals", "Hydrate before, during and after training"],
    supplements: [
      s("Beetroot / dietary nitrate", "moderate", "Improves endurance in several trials, mostly in recreational exercisers."),
      s("Caffeine", "strong", "Well-proven to improve endurance; avoid late in the day."),
      s("Iron", "strong", "Restores endurance only if you're low — test first."),
    ],
    ingredients: ["beetroot", "magnesium", "vitamin-b2", "tart-cherry"],
  },
  {
    key: "fit_strength",
    area: "fitness",
    label: "Building strength or muscle",
    title: "Strength and muscle",
    foods: ["Protein at every meal — roughly 1.2–1.6 g per kg body weight per day if you train", d("Paneer, curd, eggs, soy, dal and sprouts", { noEgg: "Paneer, curd, soy, dal and sprouts", noDairy: "Tofu, soy, dal, chana and sprouts" }), "Enough total food — muscle doesn't grow in a calorie deficit"],
    habits: ["Strength-train 2–4 times a week with progressive load", "Rest each muscle group 48 hours between hard sessions", "Sleep 7–9 hours"],
    supplements: [
      s("Creatine monohydrate", "strong", "One of the best-proven supplements for strength and muscle with training; can add some water weight."),
      s("Protein powder (whey or plant)", "strong", "Helps you reach your protein target; not needed if food already covers it."),
      s("Ashwagandha", "moderate", "A few trials show extra strength gains with training."),
    ],
    ingredients: ["ashwagandha", "magnesium", "beetroot", "vitamin-b2"],
  },

  // ── Healthy ageing ─────────────────────────────────────────────────────
  {
    key: "age_strength",
    area: "ageing",
    label: "Staying strong and active",
    title: "Strength and mobility with age",
    foods: ["Protein at every meal to protect muscle", d("Calcium foods: milk, curd, paneer, ragi, til", { noDairy: "Calcium foods: ragi, til, tofu, fortified plant milk" }), "Colourful vegetables, fruits and pulses daily"],
    habits: ["Strength exercises twice a week (even bodyweight or bands)", "Walk daily and include balance practice", "Get some sunlight for vitamin D"],
    supplements: [
      s("Protein supplements", "strong", "Help maintain muscle in older adults when combined with exercise and if diet is short."),
      s("Vitamin D", "moderate", "Supports muscle and bone, especially if you're low."),
      s("Creatine", "moderate", "Adds to strength gains from exercise in older adults."),
    ],
    ingredients: ["vitamin-d3", "vitamin-k2", "manganese", "vitamin-e"],
  },
  {
    key: "age_cells",
    area: "ageing",
    label: "Protecting my long-term health",
    title: "Long-term health",
    foods: ["A rainbow of fruits and vegetables — berries, pomegranate, greens", "Nuts, seeds and flaxseed", "Less processed food, sugar and fried snacks"],
    habits: ["Stay active most days", "Don't smoke; keep alcohol low", "Keep up regular health check-ups"],
    supplements: [
      s("Omega-3", "moderate", "Lowers triglycerides; broader anti-ageing benefits are not proven."),
      s("Coenzyme Q10", "weak", "Popular for ageing; little evidence in healthy adults."),
      s("Antioxidant blends", "weak", "Benefits from food are clearer than from pills."),
    ],
    ingredients: ["pomegranate", "grape-seed", "broccoli-sprout", "vitamin-e", "flaxseed"],
  },
  {
    key: "age_skin",
    area: "ageing",
    label: "Skin ageing",
    title: "Skin ageing",
    foods: ["Vitamin C foods: amla, guava, citrus", "Healthy fats from nuts, seeds and a little oil", "Plenty of water"],
    habits: ["Sunscreen every day — sun is the biggest cause of skin ageing", "Sleep 7–8 hours", "Don't smoke"],
    supplements: [
      s("Collagen peptides", "moderate", "Trials show improved hydration and elasticity after 8–12 weeks."),
      s("Astaxanthin", "weak", "A few small trials for skin moisture and fine lines."),
    ],
    ingredients: ["vitamin-e", "grape-seed", "pomegranate", "acai"],
  },

  // ── Liver ───────────────────────────────────────────────────────────────
  {
    key: "liver_alcohol",
    area: "liver",
    label: "I drink alcohol regularly",
    title: "Liver care with alcohol",
    foods: ["Plenty of vegetables, especially broccoli, cabbage and greens", "Coffee in moderation — linked with healthier livers", "Water between drinks"],
    habits: ["Keep at least 2–3 alcohol-free days a week", "Stay within low-risk limits — less is better", "Never mix alcohol with paracetamol overdoses or unknown herbal products"],
    supplements: [
      s("Milk thistle", "weak", "Popular for the liver; trials show little clear benefit."),
      s("Vitamin B1 (thiamine)", "moderate", "Regular drinkers often run low; deficiency is serious."),
    ],
    ingredients: ["milk-thistle", "broccoli-sprout", "ala", "amla"],
    doctorNote: "Drinking daily or heavily is best discussed with a doctor; a liver function test is simple.",
  },
  {
    key: "liver_fatty",
    area: "liver",
    label: "Fatty liver or a heavy, oily diet",
    title: "Fatty liver risk",
    foods: ["Fewer fried foods, sweets and sugary drinks", "More vegetables, pulses and whole grains", "Coffee without sugar, if you like it"],
    habits: ["Lose 5–10% of body weight if you're overweight — the biggest proven help", "150 minutes of activity a week", "Limit alcohol"],
    supplements: [
      s("Vitamin E", "moderate", "Shown to help some people with fatty liver, but only under a doctor's care."),
      s("Omega-3", "weak", "May lower liver fat a little."),
      s("Milk thistle", "weak", "Little clear evidence."),
    ],
    ingredients: ["milk-thistle", "broccoli-sprout", "ala", "wheatgrass"],
    doctorNote: "If you've been told you have fatty liver, follow your doctor's plan and get regular check-ups.",
  },
  {
    key: "liver_general",
    area: "liver",
    label: "General liver support",
    title: "Everyday liver support",
    foods: ["Cruciferous vegetables: broccoli, cabbage, cauliflower", "Amla, citrus and leafy greens", "Plenty of water"],
    habits: ["Keep alcohol low", "Be careful with unregulated herbal products — some harm the liver", "Stay at a healthy weight"],
    supplements: [
      s("Milk thistle", "weak", "Widely used; trials show little clear benefit in healthy people."),
      s("'Detox' products", "weak", "Your liver detoxifies on its own; these have no good evidence."),
    ],
    ingredients: ["milk-thistle", "broccoli-sprout", "amla", "wheatgrass"],
  },

  // ── Everyday nutrient gaps ─────────────────────────────────────────────
  {
    key: "nut_veg",
    area: "nutrients",
    label: "Vegetarian or vegan diet",
    title: "Nutrients on a plant-based diet",
    foods: [d("Milk, curd, paneer (or fortified plant milk) for B12 and calcium", { noDairy: "Fortified plant milk, tofu and ragi for B12 and calcium" }), "Dal, rajma, chana, soy for protein and iron — with lemon or amla", "Iodised salt, nuts and seeds"],
    habits: ["Get a B12 and vitamin D blood test once a year", "Keep tea/coffee away from iron-rich meals", "Include a protein food in every meal"],
    supplements: [
      s("Vitamin B12", "strong", "Strongly recommended for vegans and often needed by vegetarians; very safe."),
      s("Vitamin D", "strong", "Very effective when you're low, which is common in India."),
      s("Algae omega-3", "weak", "A plant source of DHA; benefits for most people are unclear."),
    ],
    ingredients: ["vitamin-b12", "vitamin-d3", "iron", "zinc", "iodine"],
  },
  {
    key: "nut_irregular",
    area: "nutrients",
    label: "Busy days and irregular meals",
    title: "Nutrition on busy days",
    foods: [d("Easy wins: fruit, nuts, curd, roasted chana, sprouts", { noDairy: "Easy wins: fruit, nuts, roasted chana, sprouts" }), "A simple dal-rice-sabzi plate covers a lot", "Plan one home-cooked meal you never skip"],
    habits: ["Keep healthy snacks at work or in your bag", "Don't skip breakfast", "Prep basics on weekends"],
    supplements: [
      s("Multivitamin", "weak", "Fills small gaps in an uneven diet; doesn't replace food or prevent disease on its own."),
      s("Vitamin D", "moderate", "Worth it if you're indoors most of the day and low."),
    ],
    ingredients: ["vitamin-b12", "folate", "vitamin-a", "zinc", "moringa"],
  },
  {
    key: "nut_lowveg",
    area: "nutrients",
    label: "Not many fruits and vegetables",
    title: "More fruit and vegetables",
    foods: ["Add one vegetable to every meal (even in parathas, poha or dal)", "One or two whole fruits a day — guava, banana, papaya", "Leafy greens like palak and methi a few times a week"],
    habits: ["Keep cut fruit visible at home", "Make half your plate vegetables at lunch", "Try one new vegetable a week"],
    supplements: [
      s("Multivitamin", "weak", "Can cover some vitamins, but not the fibre and plant compounds in real produce."),
      s("Fibre supplements", "moderate", "Help regularity if your diet is low in fibre."),
    ],
    ingredients: ["spinach", "moringa", "folate", "vitamin-a", "flaxseed"],
  },
  {
    key: "nut_low",
    area: "nutrients",
    label: "I've been told I'm low in a vitamin",
    title: "A known deficiency",
    foods: ["Foods rich in the nutrient you're low in — ask us or your doctor", "Vitamin C with plant iron to absorb more", "Sunlight for vitamin D"],
    habits: ["Follow the dose your doctor gave you", "Re-test after 3 months", "Tell your doctor about any supplements you take"],
    supplements: [
      s("The specific nutrient your doctor advised", "strong", "Correcting a measured deficiency is the clearest use of any supplement."),
      s("Multivitamin", "weak", "Usually too low a dose to fix a real deficiency on its own."),
    ],
    ingredients: ["vitamin-b12", "vitamin-d3", "iron", "folate", "zinc"],
    doctorNote: "A diagnosed deficiency should be treated with the dose your doctor prescribes.",
  },

  // ── Heart ───────────────────────────────────────────────────────────────
  {
    key: "heart_chol",
    area: "heart",
    label: "Cholesterol",
    title: "Cholesterol",
    foods: ["Oats, barley, rajma and other soluble-fibre foods", "Nuts, flaxseed and a little mustard or groundnut oil", d("Fewer fried foods, sweets and processed meats", { noMeat: "Fewer fried foods, sweets and packaged snacks" })],
    habits: ["150 minutes of brisk activity a week", "Reach a healthy weight", "Get a lipid test every year"],
    supplements: [
      s("Isabgol (psyllium)", "strong", "Lowers LDL cholesterol by a small but real amount."),
      s("Plant sterols", "strong", "Lower LDL when taken daily with meals."),
      s("Red yeast rice", "moderate", "Lowers LDL like a mild statin, with the same side-effect risks — only with a doctor."),
      s("Omega-3", "moderate", "Lowers triglycerides more than LDL."),
    ],
    ingredients: ["flaxseed", "vitamin-b1", "pomegranate", "grape-seed"],
    doctorNote: "Keep taking any cholesterol medicine your doctor prescribed; supplements are not a replacement.",
  },
  {
    key: "heart_bp",
    area: "heart",
    label: "Blood pressure",
    title: "Blood pressure",
    foods: ["Less salt, pickles, papad and packaged snacks", "Potassium-rich foods: banana, coconut water, leafy greens, dal", d("Beetroot and other nitrate-rich vegetables", { noRoots: "Spinach, methi and other leafy, nitrate-rich vegetables" })],
    habits: ["Walk briskly 30 minutes most days", "Keep alcohol low and don't smoke", "Check your blood pressure at home regularly"],
    supplements: [
      s("Beetroot / dietary nitrate", "moderate", "Small drops in blood pressure in several trials."),
      s("Garlic", "moderate", "Modest effect on blood pressure in some trials; can increase bleeding risk with blood thinners."),
      s("Magnesium", "weak", "Small effect; can loosen stools."),
    ],
    ingredients: ["beetroot", "folate", "vitamin-b6", "pomegranate"],
    doctorNote: "Never stop or change blood pressure medicine without your doctor.",
  },
  {
    key: "heart_prevent",
    area: "heart",
    label: "Staying heart-healthy (family history)",
    title: "Heart health",
    foods: ["Whole grains, pulses, nuts and seeds", "Plenty of vegetables and fruit", "Cook with less oil and salt"],
    habits: ["Know your numbers: BP, sugar and cholesterol yearly", "Stay active and keep a healthy waist size", "Don't smoke"],
    supplements: [
      s("Omega-3", "moderate", "Helps high triglycerides; little benefit for prevention in healthy people."),
      s("Coenzyme Q10", "weak", "Often used with statins for muscle aches; evidence is mixed."),
    ],
    ingredients: ["vitamin-b1", "folate", "vitamin-b6", "vitamin-b12", "flaxseed"],
  },

  // ── Bones & joints ─────────────────────────────────────────────────────
  {
    key: "bone_joint",
    area: "bones",
    label: "Joint pain or stiffness",
    title: "Joint comfort",
    foods: [d("Turmeric and ginger in daily cooking", { noRoots: "Turmeric and dry ginger (sonth) in daily cooking" }), d("Omega-3 sources: walnuts, flaxseed, fish if you eat it", { noMeat: "Omega-3 sources: walnuts, flaxseed, chia seeds" }), "Colourful fruits and vegetables"],
    habits: ["Keep moving gently every day — walking, cycling, swimming", "Strengthen the muscles around sore joints", "Keep a healthy weight to ease load on knees"],
    supplements: [
      s("Turmeric / curcumin", "moderate", "Several trials show less knee arthritis pain; may interact with blood thinners."),
      s("Glucosamine", "weak", "Very popular, but large trials show little benefit."),
      s("Fish oil", "weak", "Small benefit for joint stiffness in some studies."),
    ],
    ingredients: ["vitamin-d3", "vitamin-k2", "magnesium", "vitamin-c", "manganese"],
    doctorNote: "Swollen, hot or very painful joints need a doctor's check.",
  },
  {
    key: "bone_density",
    area: "bones",
    label: "Bone strength",
    title: "Bone strength",
    foods: [d("Calcium foods: milk, curd, paneer, ragi, til, leafy greens", { noDairy: "Calcium foods: ragi, til, tofu, leafy greens, fortified plant milk" }), "Protein at every meal", "Less cola and excess salt"],
    habits: ["Weight-bearing exercise: brisk walking, stairs, strength training", "15–20 minutes of sunlight a few times a week", "Don't smoke; keep alcohol low"],
    supplements: [
      s("Calcium + vitamin D", "moderate", "Reduces fractures mainly in older adults and those who are low; too much calcium can cause stones."),
      s("Vitamin K2", "weak", "Promising for bone quality, but trials are mixed."),
    ],
    ingredients: ["vitamin-d3", "vitamin-k2", "magnesium", "manganese", "zinc"],
  },
  {
    key: "bone_vitd",
    area: "bones",
    label: "Low vitamin D or little sun",
    title: "Vitamin D",
    foods: [d("Eggs, fatty fish, fortified milk or oils", { noMeat: "Eggs, fortified milk or oils", noEgg: "Fortified milk or oils", noDairy: "Fortified plant milk or oils" }), d("Mushrooms dried in the sun", { noRoots: null }), "Calcium foods alongside"],
    habits: ["Sunlight on arms and face for 15–20 minutes, mid-morning, a few times a week", "Get a vitamin D test if you're often indoors"],
    supplements: [
      s("Vitamin D3", "strong", "Very effective at correcting low levels; very high doses for long periods can be harmful."),
    ],
    ingredients: ["vitamin-d3", "vitamin-k2", "magnesium"],
  },

  // ── Men ─────────────────────────────────────────────────────────────────
  {
    key: "men_vitality",
    area: "men",
    label: "Energy and vitality",
    title: "Energy and vitality",
    foods: [d("Zinc foods: pumpkin seeds, chana, nuts, eggs", { noEgg: "Zinc foods: pumpkin seeds, chana, nuts" }), "Protein at every meal", "Fewer sugary and processed foods"],
    habits: ["Sleep 7–8 hours — short sleep lowers energy and hormones", "Strength-train 2–3 times a week", "Keep alcohol low"],
    supplements: [
      s("Ashwagandha", "moderate", "Trials show better energy, stress and modest testosterone changes."),
      s("Vitamin D", "moderate", "Supports energy and muscle mainly if you're low — common in India."),
      s("Zinc", "moderate", "Supports normal testosterone levels when intake is low."),
    ],
    ingredients: ["zinc", "ashwagandha", "selenium", "vitamin-d3", "magnesium"],
  },
  {
    key: "men_fitness",
    area: "men",
    label: "Fitness and strength",
    title: "Fitness and strength",
    foods: ["Protein at every meal", "Carbs around training: banana, oats, rice", "Plenty of water"],
    habits: ["Progressive strength training", "Rest days and good sleep", "Track your progress"],
    supplements: [
      s("Creatine monohydrate", "strong", "Well-proven for strength and muscle with training."),
      s("Protein powder", "strong", "Helps reach protein needs when food falls short."),
    ],
    ingredients: ["ashwagandha", "magnesium", "beetroot", "zinc"],
  },
  {
    key: "men_fertility",
    area: "men",
    label: "Reproductive health",
    title: "Reproductive health",
    foods: [d("Zinc and selenium foods: seeds, nuts, eggs, seafood", { noMeat: "Zinc and selenium foods: seeds, nuts, eggs", noEgg: "Zinc and selenium foods: seeds, nuts, whole grains" }), "Colourful fruits and vegetables", "Fewer processed and fried foods"],
    habits: ["Don't smoke; limit alcohol", "Keep a healthy weight", "Avoid long hot baths and laptops on your lap"],
    supplements: [
      s("Zinc", "moderate", "Supports normal fertility when intake is low."),
      s("Antioxidant combinations", "weak", "Some studies for sperm quality; evidence is low quality."),
    ],
    ingredients: ["zinc", "selenium", "ashwagandha", "vitamin-d3"],
    doctorNote: "If you've been trying for a baby for over a year, see a doctor together.",
  },

  // ── Women ───────────────────────────────────────────────────────────────
  {
    key: "women_pms",
    area: "women",
    label: "Period discomfort or PMS",
    title: "Period comfort",
    foods: [d("Calcium foods: milk, curd, ragi, til", { noDairy: "Calcium foods: ragi, til, tofu" }), "Magnesium foods: nuts, seeds, leafy greens", "Less salt, sugar and caffeine before your period"],
    habits: ["Gentle exercise and walking through your cycle", "A hot water bag for cramps", "Keep sleep regular"],
    supplements: [
      s("Vitamin B6", "moderate", "Some trials show fewer PMS symptoms; high doses over time can harm nerves."),
      s("Calcium", "moderate", "Shown to ease PMS mood and bloating."),
      s("Magnesium", "weak", "May help cramps and PMS."),
    ],
    ingredients: ["vitamin-b6", "magnesium", "vitamin-d3", "folate"],
    doctorNote: "Severe pain that stops daily activities should be checked by a gynaecologist.",
  },
  {
    key: "women_heavy",
    area: "women",
    label: "Heavy periods or feeling drained",
    title: "Heavy periods and iron",
    foods: ["Iron foods: dal, rajma, chana, leafy greens, jaggery in moderation", "Vitamin C with meals: lemon, amla, guava", "Keep tea/coffee an hour away from meals"],
    habits: ["Get a haemoglobin and ferritin test", "Rest more on heavy days", "Track your cycle"],
    supplements: [
      s("Iron", "strong", "Very effective for low iron from heavy periods; take after a test — it often upsets the stomach."),
      s("Vitamin C", "weak", "Helps your body absorb plant iron."),
    ],
    ingredients: ["iron", "folate", "vitamin-b6", "vitamin-d3"],
    doctorNote: "Very heavy periods (changing pads every 1–2 hours) need a gynaecologist's check.",
  },
  {
    key: "women_pcos",
    area: "women",
    label: "PCOS or irregular periods",
    title: "PCOS and cycle health",
    foods: ["High-fibre foods: millets, pulses, vegetables", "Protein at every meal", "Fewer sweets, refined flour and sugary drinks"],
    habits: ["Regular exercise, including strength training", "Steady sleep", "Even small weight loss (5%) can help cycles"],
    supplements: [
      s("Inositol", "moderate", "Trials show better cycle regularity and insulin markers in PCOS — use with your doctor."),
      s("Vitamin D", "weak", "Often low in PCOS; benefits beyond correcting it are unclear."),
    ],
    ingredients: ["vitamin-b6", "folate", "magnesium", "vitamin-d3"],
    doctorNote: "PCOS and irregular periods should be managed with a doctor.",
  },
  {
    key: "women_meno",
    area: "women",
    label: "Menopause changes",
    title: "Menopause",
    foods: ["Calcium and vitamin D foods for bones", "Soy foods (tofu, soy chunks) and flaxseed", "Less caffeine, alcohol and spicy food if hot flushes are a problem"],
    habits: ["Strength and weight-bearing exercise", "Keep the bedroom cool", "Relaxation or breathing practice"],
    supplements: [
      s("Soy isoflavones", "moderate", "May modestly reduce hot flushes."),
      s("Black cohosh", "weak", "Mixed results; rare liver problems reported."),
      s("Calcium + vitamin D", "moderate", "Supports bone health after menopause."),
    ],
    ingredients: ["vitamin-d3", "magnesium", "vitamin-b6", "biotin"],
  },

  // ── Weight ──────────────────────────────────────────────────────────────
  {
    key: "weight_cravings",
    area: "weight",
    label: "Cravings and snacking",
    title: "Cravings",
    foods: ["Protein and fibre at every meal to stay full", d("Keep easy snacks at hand: fruit, roasted chana, curd, nuts", { noDairy: "Keep easy snacks at hand: fruit, roasted chana, nuts" }), "Fewer sugary drinks — they don't fill you up"],
    habits: ["Don't skip meals", "Sleep 7–8 hours — short sleep raises hunger hormones", "Pause and drink water before snacking"],
    supplements: [
      s("Glucomannan / psyllium fibre", "moderate", "Can help you feel fuller; effects on weight are small."),
      s("Protein powder", "moderate", "Helps fullness when meals are low in protein."),
      s("Garcinia", "weak", "Little to no effect in good trials."),
    ],
    ingredients: ["phgg", "inulin", "vitamin-b6", "vitamin-b3"],
  },
  {
    key: "weight_slow",
    area: "weight",
    label: "Losing weight is slow",
    title: "Steady weight loss",
    foods: ["Half your plate vegetables, a quarter protein, a quarter grains", "Smaller portions of rice and roti", "Fewer fried foods and sweets"],
    habits: ["Aim for 7,000–10,000 steps a day", "Strength-train twice a week to protect muscle", "Track progress weekly, not daily"],
    supplements: [
      s("Green tea extract", "weak", "Tiny effect; concentrated extracts have caused liver injury."),
      s("Fibre supplements", "moderate", "Help fullness; small effect on weight."),
      s("'Fat burners'", "weak", "No good evidence and sometimes unsafe ingredients."),
    ],
    ingredients: ["phgg", "inulin", "vitamin-b2", "vitamin-b5"],
    doctorNote: "Unexplained weight gain can come from thyroid or hormone issues — worth checking.",
  },
  {
    key: "weight_emotional",
    area: "weight",
    label: "Eating when stressed or bored",
    title: "Emotional eating",
    foods: ["Regular meals so you're not over-hungry", "Healthy swaps you enjoy for your usual comfort foods", "Keep tempting snacks out of sight"],
    habits: ["Notice the trigger: stress, boredom or tiredness", "Try a 10-minute walk or call a friend first", "Eat sitting down, without screens"],
    supplements: [
      s("Ashwagandha", "weak", "Small trials suggest less stress-related eating."),
      s("Protein / fibre", "moderate", "Help fullness at meals."),
    ],
    ingredients: ["phgg", "vitamin-b6", "inulin", "vitamin-b3"],
  },

  // ── Blood sugar ─────────────────────────────────────────────────────────
  {
    key: "sugar_crash",
    area: "sugar",
    label: "Energy crash after meals",
    title: "After-meal energy dips",
    foods: ["Start meals with vegetables or salad, then protein, then carbs", "Swap white rice and maida for millets, brown rice or whole wheat", d("Add dal, curd or eggs to carb-heavy meals", { noEgg: "Add dal or curd to carb-heavy meals", noDairy: "Add dal, chana or tofu to carb-heavy meals" })],
    habits: ["Walk 10–15 minutes after meals", "Avoid sugary drinks and sweets on an empty stomach", "Keep portions of rice and roti moderate"],
    supplements: [
      s("Fenugreek (methi)", "moderate", "Lowers post-meal blood sugar a little in several trials."),
      s("Psyllium", "moderate", "Slows sugar absorption when taken with meals."),
      s("Cinnamon", "weak", "Small, inconsistent effects."),
    ],
    ingredients: ["fenugreek", "phgg", "vitamin-b1", "magnesium"],
  },
  {
    key: "sugar_cravings",
    area: "sugar",
    label: "Strong sugar cravings",
    title: "Sugar cravings",
    foods: ["Protein and fibre at breakfast", "Fruit instead of sweets", "Fewer sugary drinks — they drive more cravings"],
    habits: ["Don't keep sweets at home", "Sleep well — tiredness increases cravings", "Wait 10 minutes before giving in"],
    supplements: [
      s("Chromium", "weak", "Popular for cravings; evidence is weak."),
      s("Fibre supplements", "moderate", "Help fullness and steadier sugar."),
    ],
    ingredients: ["fenugreek", "zinc", "phgg", "magnesium"],
  },
  {
    key: "sugar_risk",
    area: "sugar",
    label: "High sugar or family history of diabetes",
    title: "Blood sugar risk",
    foods: ["Millets, pulses, vegetables and whole grains", "Very few sweets, juices and sugary drinks", "Smaller portions of rice and roti"],
    habits: ["150 minutes of activity a week", "Reach a healthy weight — even 5% loss lowers risk", "Get your HbA1c checked yearly"],
    supplements: [
      s("Berberine", "moderate", "Lowers blood sugar in trials, but interacts with many medicines — only with a doctor."),
      s("Fenugreek", "moderate", "Modest effect on blood sugar."),
      s("Cinnamon", "weak", "Small, inconsistent effects."),
    ],
    ingredients: ["fenugreek", "zinc", "magnesium", "vitamin-b1"],
    doctorNote: "If you take diabetes medicine, check with your doctor before any supplement — sugar can drop too low.",
  },
];

// Each concern's follow-up question (drafted separately for review — see concernDetails.ts).
for (const c of concerns) if (CONCERN_DETAILS[c.key]) c.detail = CONCERN_DETAILS[c.key];

/** Concerns for one focus area, in library order. */
export const concernsFor = (area: string) => concerns.filter((c) => c.area === area);
