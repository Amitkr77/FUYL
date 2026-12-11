/**
 * Concern follow-ups (Q3) — one short question per concern, asked right after
 * the person picks it. Each answer makes sections 2–3 of the report more
 * specific: its foods and habits go first in that priority's block, and it can
 * move a supplement to the top.
 *
 * DRAFT CONTENT — written for nutritionist review before going live. Rules:
 *   - every option must change the report (add a food, a habit or a supplement order)
 *   - plain, everyday Indian foods; diet versions (d()) wherever a tip names meat, eggs, dairy or roots
 *   - supplement names must match the concern's own list exactly (concerns.ts)
 *   - no medical claims; when an answer suggests a doctor, say so in a habit
 */

import type { ConcernDetail, DietFood } from "@/engine";

/** A food tip with diet versions: noMeat, noEgg, noDairy (vegan), noRoots (Jain); null drops it. */
const d = (text: string, v: Omit<Exclude<DietFood, string>, "text">): DietFood => ({ text, ...v });

export const CONCERN_DETAILS: Record<string, ConcernDetail> = {
  // ─── Energy ───────────────────────────────────────────────────────────────
  energy_tired: {
    prompt: "When is the tiredness worst?",
    options: [
      { value: "morning", label: "From the moment I wake up", summary: "worst from the moment you wake", habits: ["Check your sleep first: 7–8 hours, same times daily, no phone in bed"] },
      { value: "allday", label: "All day, every day", summary: "all day, every day", habits: ["Tiredness every day for weeks is worth a blood test — haemoglobin, B12, vitamin D and thyroid"], supplements: ["Iron", "Vitamin B12"] },
      { value: "busy", label: "On busy or stressful days", summary: "worst on busy, stressful days", habits: ["Plan two 5-minute breaks on busy days — a short walk or slow breathing"], supplements: ["Ashwagandha"] },
    ],
  },
  energy_slump: {
    prompt: "What does your lunch usually look like?",
    options: [
      { value: "heavy", label: "Big and carb-heavy (rice, roti)", summary: "after a big, carb-heavy lunch", foods: ["Halve the rice or roti and add a bowl of dal or sabzi instead"] },
      { value: "skip", label: "Late, or I skip it", summary: "when lunch is late or skipped", foods: ["Eat lunch by 2 pm — keep a fruit and nuts handy for late days"] },
      { value: "outside", label: "Usually eaten outside", summary: "when lunch is eaten outside", foods: ["Outside, pick dal, grilled or tandoori options and salad over fried or creamy dishes"] },
    ],
  },
  energy_stamina: {
    prompt: "When do you notice it most?",
    options: [
      { value: "stairs", label: "Climbing stairs or walking fast", summary: "on stairs and fast walks", habits: ["Getting breathless on stairs is worth a check-up, including haemoglobin"], supplements: ["Iron"] },
      { value: "workout", label: "During workouts or sport", summary: "during workouts and sport", foods: ["A banana or a few dates 30–60 minutes before training"], supplements: ["Beetroot juice / dietary nitrate"] },
      { value: "end", label: "By the end of the day", summary: "by the end of the day", foods: ["Don't run on empty — a protein-rich snack around 4–5 pm"] },
    ],
  },

  // ─── Gut ──────────────────────────────────────────────────────────────────
  gut_regular: {
    prompt: "What's it like for you?",
    options: [
      { value: "hard", label: "Hard, or I have to strain", summary: "hard stools or straining", foods: ["Soaked prunes, figs or raisins in the morning"], supplements: ["Isabgol (psyllium husk)"] },
      { value: "days", label: "I skip days", summary: "skipping days", habits: ["Give yourself unhurried toilet time at the same hour each morning"] },
      { value: "travel", label: "Mostly when travelling or routine changes", summary: "mostly when routine changes", habits: ["Carry isabgol or fruit and keep water up when you travel"] },
    ],
  },
  gut_bloat: {
    prompt: "When does the bloating happen?",
    options: [
      { value: "meals", label: "Soon after meals", summary: "mostly soon after meals", habits: ["Stop at about 80% full and leave a gap between meals"], supplements: ["Digestive enzymes"] },
      { value: "dairy", label: "After milk or dairy", summary: "after milk or dairy", foods: [d("Try curd or buttermilk instead of plain milk, or lactose-free milk", { noDairy: null })] },
      { value: "evening", label: "It builds through the day", summary: "building through the day", foods: ["A lighter, earlier dinner with cooked vegetables"], supplements: ["Peppermint oil capsules"] },
      { value: "beans", label: "After dal, rajma or chana", summary: "after dal, rajma or chana", foods: [d("Soak pulses overnight, cook them well, and add hing and ginger", { noRoots: "Soak pulses overnight, cook them well, and add hing and dry ginger (saunth)" })] },
    ],
  },
  gut_acidity: {
    prompt: "When does it bother you most?",
    options: [
      { value: "night", label: "At night or lying down", summary: "mostly at night", habits: ["Sleep on your left side — it can ease night-time heartburn"] },
      { value: "empty", label: "On an empty stomach", summary: "on an empty stomach", foods: ["Don't start the day with tea or coffee alone — have it with a few nuts or a biscuit"] },
      { value: "spicy", label: "After spicy or oily food", summary: "after spicy or oily food", foods: ["Cool the plate: curd, cucumber and less chilli or oil"].map((t) => d(t, { noDairy: "Cool the plate: cucumber, coconut and less chilli or oil" })) },
    ],
  },
  gut_antibiotic: {
    prompt: "How long has your gut felt off?",
    options: [
      { value: "weeks", label: "A few weeks", summary: "for a few weeks", foods: [d("A bowl of curd or a glass of buttermilk with lunch every day", { noDairy: "Fermented foods like idli, dosa batter or homemade kanji daily" })], supplements: ["Probiotics"] },
      { value: "months", label: "More than 2 months", summary: "for more than 2 months", habits: ["Changes lasting over 2 months are worth checking with a doctor"] },
      { value: "loose", label: "Mostly loose motions", summary: "mostly loose motions", foods: ["Simple foods while it settles: khichdi, banana, curd rice, plenty of fluids"].map((t) => d(t, { noDairy: "Simple foods while it settles: khichdi, banana, rice, plenty of fluids" })) },
    ],
  },

  // ─── Immunity ─────────────────────────────────────────────────────────────
  imm_colds: {
    prompt: "When do you usually fall ill?",
    options: [
      { value: "season", label: "When the season changes", summary: "when the season changes", foods: [d("Haldi, ginger and tulsi in warm drinks during season changes", { noRoots: "Haldi, tulsi and dry ginger (saunth) in warm drinks during season changes" })] },
      { value: "travel", label: "After travel or crowds", summary: "after travel or crowds", habits: ["Carry a hand sanitiser and keep hands away from your face in crowds"] },
      { value: "tired", label: "When I'm run-down or not sleeping", summary: "when run-down or short of sleep", habits: ["Treat early tiredness as a signal — sleep in, rest, hydrate"], supplements: ["Vitamin D"] },
    ],
  },
  imm_recovery: {
    prompt: "What lingers the longest?",
    options: [
      { value: "tired", label: "Tiredness", summary: "tiredness lingers", foods: ["Extra protein for 2 weeks after illness to rebuild"] },
      { value: "cough", label: "Cough or sore throat", summary: "cough or sore throat lingers", foods: [d("Warm water with honey and ginger, steam twice a day", { noRoots: "Warm water with honey and tulsi, steam twice a day" })], habits: ["A cough lasting over 3 weeks needs a doctor's check"] },
      { value: "appetite", label: "Poor appetite", summary: "appetite stays low", foods: ["Small, frequent meals — soups, khichdi, fruit, curd"].map((t) => d(t, { noDairy: "Small, frequent meals — soups, khichdi, fruit, soy curd" })) },
    ],
  },
  imm_general: {
    prompt: "Which fits you best?",
    options: [
      { value: "indoor", label: "I'm mostly indoors", summary: "mostly indoors", habits: ["15–20 minutes of mid-morning sun on arms and face a few days a week"], supplements: ["Vitamin D"] },
      { value: "stress", label: "I'm often stressed or short of sleep", summary: "often stressed or short of sleep", habits: ["Protect sleep first — it's the base of good immunity"] },
      { value: "food", label: "My diet isn't very varied", summary: "not a very varied diet", foods: ["Aim for 5 colours on your plate across the day"], supplements: ["Vitamin C"] },
    ],
  },

  // ─── Stress ───────────────────────────────────────────────────────────────
  stress_anxious: {
    prompt: "How does it show up most?",
    options: [
      { value: "body", label: "Racing heart or tight chest", summary: "a racing heart or tight chest", habits: ["Box breathing: in 4, hold 4, out 4, hold 4 — for 2 minutes"] },
      { value: "thoughts", label: "Racing or worrying thoughts", summary: "racing, worrying thoughts", habits: ["Write worries down before bed and set a time to deal with them"], supplements: ["L-theanine"] },
      { value: "sleep", label: "It keeps me awake", summary: "keeping you awake", foods: ["A warm, caffeine-free drink in the evening — chamomile or haldi milk"].map((t) => d(t, { noDairy: "A warm, caffeine-free drink in the evening — chamomile or haldi with plant milk" })), supplements: ["Magnesium", "Chamomile"] },
    ],
  },
  stress_burnout: {
    prompt: "What's driving it most?",
    options: [
      { value: "work", label: "Work or studies", summary: "driven by work or studies", habits: ["Set a hard stop time and a short wind-down ritual after work"] },
      { value: "home", label: "Family or caregiving", summary: "driven by family or caregiving", habits: ["Ask for help with one task a week — rest is part of caring"] },
      { value: "both", label: "Everything at once", summary: "everything at once", habits: ["Pick the one change that frees the most time and start there — talking to a counsellor helps too"] },
    ],
  },
  stress_mood: {
    prompt: "Which fits best?",
    options: [
      { value: "winter", label: "Worse in winter or gloomy weather", summary: "worse in gloomy weather", habits: ["Sit near a window or step out in the first hour after waking"], supplements: ["Vitamin D"] },
      { value: "hunger", label: "Worse when I'm hungry", summary: "worse when hungry", foods: ["Never go more than 4–5 hours without food — keep nuts or fruit with you"] },
      { value: "long", label: "Low most days for 2+ weeks", summary: "low most days for 2+ weeks", habits: ["Low mood most days for over 2 weeks is worth talking to a doctor or counsellor about"] },
    ],
  },

  // ─── Sleep ────────────────────────────────────────────────────────────────
  sleep_onset: {
    prompt: "What keeps you awake?",
    options: [
      { value: "mind", label: "My mind won't switch off", summary: "a busy mind", habits: ["Write a to-do list for tomorrow before bed to park your thoughts"], supplements: ["Ashwagandha"] },
      { value: "phone", label: "I'm on my phone late", summary: "late phone use", habits: ["Charge your phone outside the bedroom"] },
      { value: "late", label: "Late shifts or a changing schedule", summary: "a changing schedule", habits: ["Keep wake time fixed, even after a late night — it resets the body clock fastest"], supplements: ["Melatonin"] },
    ],
  },
  sleep_waking: {
    prompt: "What usually wakes you?",
    options: [
      { value: "toilet", label: "Needing the toilet", summary: "needing the toilet", foods: ["Have most of your fluids before 7 pm"] },
      { value: "heat", label: "Feeling hot, or noise", summary: "heat or noise", habits: ["Use a fan or AC at 24–26 °C, and earplugs or white noise if it's noisy"] },
      { value: "early", label: "I wake too early and can't sleep again", summary: "waking too early", habits: ["Get bright daylight later in the day and avoid early naps"], supplements: ["Melatonin"] },
      { value: "snore", label: "Snoring or gasping (or I've been told so)", summary: "snoring or gasping", habits: ["Loud snoring with gasping can be sleep apnoea — please see a doctor"] },
    ],
  },
  sleep_unrefreshed: {
    prompt: "How many hours do you actually get on weekdays?",
    options: [
      { value: "short", label: "Under 6 hours", summary: "under 6 hours on weekdays", habits: ["Move bedtime 15 minutes earlier each week until you reach 7 hours"] },
      { value: "enough", label: "7 or more, but still tired", summary: "7+ hours but still tired", habits: ["Feeling tired after enough sleep is worth a check — thyroid, iron and sleep apnoea"] },
      { value: "weekend", label: "I catch up on weekends", summary: "catching up on weekends", habits: ["Keep weekend wake-up within an hour of weekdays"] },
    ],
  },

  // ─── Focus ────────────────────────────────────────────────────────────────
  focus_fog: {
    prompt: "When is the fog worst?",
    options: [
      { value: "morning", label: "Mornings", summary: "worst in the mornings", foods: ["A breakfast with protein — eggs, paneer, besan chilla or sprouts"].map((t) => d(t, { noEgg: "A breakfast with protein — paneer, besan chilla or sprouts", noDairy: "A breakfast with protein — besan chilla, tofu or sprouts" })) },
      { value: "after", label: "After meals", summary: "worst after meals", foods: ["Lighter lunches with more vegetables and protein, less rice"] },
      { value: "always", label: "Most of the day", summary: "most of the day", habits: ["Fog most of the day for weeks is worth a B12, iron and thyroid check"], supplements: ["Vitamin B12"] },
    ],
  },
  focus_concentration: {
    prompt: "What gets in the way most?",
    options: [
      { value: "phone", label: "Phone and notifications", summary: "phone and notifications", habits: ["Turn off non-essential notifications and batch messages to set times"] },
      { value: "tired", label: "Feeling tired", summary: "tiredness", habits: ["Fix sleep first — one short night cuts focus the next day"], supplements: ["Caffeine"] },
      { value: "restless", label: "Restlessness — I can't sit still", summary: "restlessness", habits: ["Move for 5 minutes before deep work — a brisk walk or stairs"] },
    ],
  },
  focus_memory: {
    prompt: "What do you forget most?",
    options: [
      { value: "names", label: "Names and words", summary: "names and words", habits: ["Say a new name aloud and link it to something you know"] },
      { value: "tasks", label: "Tasks and appointments", summary: "tasks and appointments", habits: ["Use one place for reminders — a phone calendar or notebook"] },
      { value: "worse", label: "It's clearly getting worse", summary: "clearly getting worse", habits: ["Memory that's clearly getting worse should be checked by a doctor"], supplements: ["Vitamin B12"] },
    ],
  },

  // ─── Skin, hair & nails ───────────────────────────────────────────────────
  skin_hairfall: {
    prompt: "How did the hair fall start?",
    options: [
      { value: "sudden", label: "Suddenly, after illness, stress or a diet", summary: "suddenly, after illness, stress or a diet", habits: ["This kind of shedding usually settles in 3–6 months once the cause is past"] },
      { value: "gradual", label: "Gradual thinning over time", summary: "gradual thinning", habits: ["Gradual thinning is worth showing a dermatologist early"] },
      { value: "periods", label: "With heavy periods or feeling drained", summary: "with heavy periods or tiredness", foods: ["Iron-rich foods daily — dal, rajma, greens, with lemon or amla"], supplements: ["Iron"] },
    ],
  },
  skin_dull: {
    prompt: "Which fits your skin best?",
    options: [
      { value: "dry", label: "Dry or tight", summary: "dry or tight", foods: ["A spoon of ghee, nuts or seeds daily for healthy fats"].map((t) => d(t, { noDairy: "A spoon of nuts, seeds or cold-pressed oil daily for healthy fats" })) },
      { value: "dull", label: "Dull or uneven", summary: "dull or uneven", foods: ["Amla, guava or citrus daily for vitamin C"], supplements: ["Vitamin C"] },
      { value: "sun", label: "I'm in the sun a lot", summary: "lots of sun", habits: ["Reapply sunscreen every 2–3 hours outdoors and wear a cap"] },
    ],
  },
  skin_acne: {
    prompt: "When do breakouts happen?",
    options: [
      { value: "periods", label: "Around my periods", summary: "around periods", habits: ["Acne with irregular periods can point to PCOS — worth a check"] },
      { value: "sweets", label: "After sweets or junk food", summary: "after sweets or junk food", foods: ["Swap sweets and fried snacks for fruit, nuts or roasted chana"] },
      { value: "stress", label: "When I'm stressed", summary: "when stressed", habits: ["Keep sleep regular — stress and short sleep both trigger breakouts"], supplements: ["Zinc"] },
    ],
  },
  skin_nails: {
    prompt: "What happens to your nails?",
    options: [
      { value: "split", label: "They split or peel", summary: "splitting or peeling", habits: ["Rub a little oil into nails at night"], supplements: ["Biotin"] },
      { value: "slow", label: "They grow slowly or break", summary: "slow-growing or breaking", foods: [d("A protein food at every meal — eggs, dal, paneer, soy", { noEgg: "A protein food at every meal — dal, paneer, soy", noDairy: "A protein food at every meal — dal, tofu, soy" })] },
      { value: "pale", label: "Pale or spoon-shaped", summary: "pale or spoon-shaped", habits: ["Pale or spoon-shaped nails can be a sign of low iron — get a blood test"], supplements: ["Iron"] },
    ],
  },

  // ─── Fitness ──────────────────────────────────────────────────────────────
  fit_sore: {
    prompt: "How do you usually train?",
    options: [
      { value: "weights", label: "Weights or strength", summary: "weights or strength training", foods: ["20–30 g of protein after training — curd, paneer, eggs or a shake"].map((t) => d(t, { noEgg: "20–30 g of protein after training — curd, paneer or a shake", noDairy: "20–30 g of protein after training — tofu, soy or a plant shake" })), supplements: ["Protein powder (whey or plant)"] },
      { value: "cardio", label: "Running or cardio", summary: "running or cardio", foods: ["Refuel with carbs and protein within 2 hours — banana with curd or poha with peanuts"].map((t) => d(t, { noDairy: "Refuel with carbs and protein within 2 hours — banana with peanut butter or poha with peanuts" })) },
      { value: "new", label: "I've just started", summary: "just started training", habits: ["Soreness in the first weeks is normal — keep sessions short and build slowly"] },
    ],
  },
  fit_endurance: {
    prompt: "What's your main activity?",
    options: [
      { value: "run", label: "Running or cycling", summary: "running or cycling", foods: ["For sessions over an hour, take water and a banana or dates along"], supplements: ["Beetroot / dietary nitrate"] },
      { value: "sport", label: "Team sport", summary: "team sport", habits: ["Add short sprint intervals once a week to match game demands"] },
      { value: "gym", label: "Gym classes or circuits", summary: "gym classes or circuits", habits: ["Add one steady 30–40 minute cardio session a week to build your base"] },
    ],
  },
  fit_strength: {
    prompt: "How much protein do you get now?",
    options: [
      { value: "low", label: "Not much — mostly roti, rice, sabzi", summary: "not much protein yet", foods: [d("Add a protein to every meal: dal, paneer, eggs, soy chunks or curd", { noEgg: "Add a protein to every meal: dal, paneer, soy chunks or curd", noDairy: "Add a protein to every meal: dal, tofu, soy chunks or peanuts" })], supplements: ["Protein powder (whey or plant)"] },
      { value: "some", label: "Some, but not every meal", summary: "some protein, not every meal", foods: ["Make breakfast count — it's usually the meal with the least protein"] },
      { value: "plenty", label: "Plenty — I track it", summary: "plenty of protein", habits: ["Focus on progressive overload — add a little weight or reps each week"], supplements: ["Creatine monohydrate"] },
    ],
  },

  // ─── Ageing ───────────────────────────────────────────────────────────────
  age_strength: {
    prompt: "What would you like to keep doing easily?",
    options: [
      { value: "stairs", label: "Stairs, carrying bags, getting up", summary: "everyday strength", habits: ["Practise sit-to-stand from a chair: 10 times, twice a day"] },
      { value: "balance", label: "Walking steadily without falls", summary: "steady balance", habits: ["Stand on one leg while brushing your teeth (hold a counter)"] },
      { value: "active", label: "Sport, travel and staying active", summary: "an active life", habits: ["Mix walking with strength work twice a week"], supplements: ["Creatine"] },
    ],
  },
  age_cells: {
    prompt: "What concerns you most?",
    options: [
      { value: "heart", label: "Heart and blood sugar", summary: "heart and blood sugar", habits: ["Know your numbers: BP, sugar and cholesterol yearly"] },
      { value: "brain", label: "Memory and brain health", summary: "memory and brain health", foods: ["Walnuts, berries and leafy greens a few times a week"] },
      { value: "family", label: "Family history of illness", summary: "family history", habits: ["Tell your doctor your family history — some tests are worth starting earlier"] },
    ],
  },
  age_skin: {
    prompt: "What bothers you most?",
    options: [
      { value: "lines", label: "Fine lines and wrinkles", summary: "fine lines", habits: ["Use a moisturiser and sunscreen every morning"], supplements: ["Collagen peptides"] },
      { value: "spots", label: "Dark spots or uneven tone", summary: "dark spots", habits: ["Daily sunscreen is the main fix for dark spots — reapply outdoors"] },
      { value: "dry", label: "Dryness and thinning", summary: "dryness and thinning", foods: ["Healthy fats daily: nuts, seeds and a little oil or ghee"].map((t) => d(t, { noDairy: "Healthy fats daily: nuts, seeds and a little oil" })) },
    ],
  },

  // ─── Liver ────────────────────────────────────────────────────────────────
  liver_alcohol: {
    prompt: "How much do you usually drink on a drinking day?",
    options: [
      { value: "1_2", label: "1–2 drinks", summary: "1–2 drinks on a drinking day", habits: ["Alternate each drink with a glass of water"] },
      { value: "3_4", label: "3–4 drinks", summary: "3–4 drinks on a drinking day", habits: ["Cut back to 2 at most — set the limit before you start"], supplements: ["Vitamin B1 (thiamine)"] },
      { value: "5p", label: "5 or more", summary: "5 or more drinks on a drinking day", habits: ["Five or more drinks at a time is worth discussing with a doctor, including a liver test"], supplements: ["Vitamin B1 (thiamine)"] },
    ],
  },
  liver_fatty: {
    prompt: "Which fits best?",
    options: [
      { value: "told", label: "A scan or doctor said fatty liver", summary: "fatty liver found on a scan", habits: ["Follow up with your doctor — fatty liver can reverse with weight loss"] },
      { value: "weight", label: "I carry weight around my waist", summary: "weight around the waist", habits: ["Aim to lose 5–10% of your weight over 6 months"] },
      { value: "diet", label: "I eat a lot of fried or sweet food", summary: "lots of fried or sweet food", foods: ["Limit fried snacks and sweets to twice a week"] },
    ],
  },
  liver_general: {
    prompt: "Why are you thinking about your liver?",
    options: [
      { value: "meds", label: "I take regular medicines", summary: "regular medicines", habits: ["Ask your doctor whether your medicines need liver tests"] },
      { value: "herbal", label: "I use herbal or 'detox' products", summary: "herbal or detox products", habits: ["Tell your doctor about every herbal product — some stress the liver"] },
      { value: "general", label: "Just want to stay healthy", summary: "general prevention", foods: ["Include a cruciferous vegetable (cabbage, cauliflower, broccoli) most days"] },
    ],
  },

  // ─── Everyday nutrition ───────────────────────────────────────────────────
  nut_veg: {
    prompt: "Which fits you?",
    options: [
      { value: "veg", label: "Vegetarian with dairy", summary: "vegetarian with dairy", foods: [d("A glass of milk or a bowl of curd daily for B12", { noDairy: null })], supplements: ["Vitamin B12"] },
      { value: "vegan", label: "Vegan — no dairy", summary: "vegan", foods: ["Fortified plant milk or cereal daily for B12 and calcium"], supplements: ["Vitamin B12", "Vitamin D"] },
      { value: "new", label: "Recently gone plant-based", summary: "recently plant-based", habits: ["Get a baseline B12, iron and vitamin D test"] },
    ],
  },
  nut_irregular: {
    prompt: "Which meal do you miss most?",
    options: [
      { value: "breakfast", label: "Breakfast", summary: "missing breakfast", foods: ["A 2-minute breakfast: fruit with nuts, or curd with poha"].map((t) => d(t, { noDairy: "A 2-minute breakfast: fruit with nuts, or poha with peanuts" })) },
      { value: "lunch", label: "Lunch", summary: "missing lunch", foods: ["Pack a simple tiffin — roti-sabzi, a sandwich or sprouts"] },
      { value: "dinner", label: "Dinner comes very late", summary: "very late dinners", foods: ["Have a light snack at 6 pm so dinner can be smaller"] },
    ],
  },
  nut_lowveg: {
    prompt: "What gets in the way?",
    options: [
      { value: "taste", label: "I don't like many vegetables", summary: "not liking many vegetables", foods: ["Hide vegetables in parathas, dal, soups and chutneys"] },
      { value: "time", label: "No time to cook them", summary: "no time to cook them", foods: ["Use quick options: cucumber, carrot, tomato, frozen peas and corn"].map((t) => d(t, { noRoots: "Use quick options: cucumber, tomato, frozen peas and corn" })) },
      { value: "outside", label: "I eat out a lot", summary: "eating out a lot", foods: ["When eating out, order one vegetable dish or a salad with every meal"] },
    ],
  },
  nut_low: {
    prompt: "Which one are you low in?",
    options: [
      { value: "b12", label: "Vitamin B12", summary: "low B12", foods: [d("Milk, curd, eggs or fortified foods daily", { noEgg: "Milk, curd or fortified foods daily", noDairy: "Fortified plant milk or cereal daily" })] },
      { value: "d", label: "Vitamin D", summary: "low vitamin D", habits: ["Mid-morning sun on arms and face, 15–20 minutes, a few times a week"] },
      { value: "iron", label: "Iron or haemoglobin", summary: "low iron", foods: ["Iron foods with lemon or amla; tea and coffee an hour away from meals"] },
      { value: "other", label: "Something else", summary: "another nutrient", habits: ["Ask your doctor which foods are richest in that nutrient"] },
    ],
  },

  // ─── Heart ────────────────────────────────────────────────────────────────
  heart_chol: {
    prompt: "Which fits best?",
    options: [
      { value: "high", label: "A test showed high cholesterol", summary: "high on a test", habits: ["Re-test in 3 months after diet changes and review with your doctor"], supplements: ["Isabgol (psyllium)"] },
      { value: "border", label: "Borderline", summary: "borderline", foods: ["A bowl of oats or barley daily for soluble fibre"] },
      { value: "family", label: "Runs in my family", summary: "runs in the family", habits: ["With family history, start lipid tests early and repeat yearly"] },
    ],
  },
  heart_bp: {
    prompt: "Which fits best?",
    options: [
      { value: "meds", label: "I take BP medicine", summary: "on BP medicine", habits: ["Keep taking your medicine — check with your doctor before any supplement"] },
      { value: "high", label: "Readings have been high, no medicine yet", summary: "high readings, no medicine", habits: ["Check BP twice a week at home and share the log with your doctor"] },
      { value: "salty", label: "I eat salty food often", summary: "salty food often", foods: ["Skip the salt shaker and limit pickles, papad and namkeen to once a week"] },
    ],
  },
  heart_prevent: {
    prompt: "What's the history?",
    options: [
      { value: "parent", label: "A parent had heart disease early", summary: "a parent with early heart disease", habits: ["Tell your doctor — early family history means earlier and more regular checks"] },
      { value: "self", label: "I've had borderline readings", summary: "borderline readings", habits: ["Re-check BP, sugar and lipids every 6–12 months"] },
      { value: "general", label: "Just want to stay healthy", summary: "general prevention", foods: ["A handful of nuts most days and fish twice a week if you eat it"].map((t) => d(t, { noMeat: "A handful of nuts and a spoon of flaxseed most days" })) },
    ],
  },

  // ─── Bones & joints ───────────────────────────────────────────────────────
  bone_joint: {
    prompt: "Where is it worst?",
    options: [
      { value: "knees", label: "Knees", summary: "knees", habits: ["Strengthen your thighs: straight-leg raises and wall sits"] },
      { value: "back", label: "Back or neck", summary: "back or neck", habits: ["Break up long sitting every 30–45 minutes and check your desk setup"] },
      { value: "morning", label: "Stiff joints in the morning", summary: "morning stiffness", habits: ["Morning stiffness over 30 minutes or swollen joints needs a doctor's check"], supplements: ["Turmeric / curcumin"] },
    ],
  },
  bone_density: {
    prompt: "Which fits you?",
    options: [
      { value: "test", label: "A test showed low bone density", summary: "low density on a test", habits: ["Follow your doctor's plan and ask about re-testing"], supplements: ["Calcium + vitamin D"] },
      { value: "meno", label: "I'm past menopause", summary: "past menopause", foods: [d("Three calcium servings a day: milk, curd, paneer, ragi or til", { noDairy: "Three calcium servings a day: fortified plant milk, tofu, ragi or til" })] },
      { value: "prevent", label: "Just want strong bones", summary: "prevention", habits: ["Add 10 minutes of skipping, stairs or jumping to your week"] },
    ],
  },
  bone_vitd: {
    prompt: "Have you had your vitamin D tested?",
    options: [
      { value: "low", label: "Yes, it was low", summary: "tested low", habits: ["Take the dose your doctor advised and re-test after 3 months"], supplements: ["Vitamin D3"] },
      { value: "no", label: "No, but I get little sun", summary: "little sun, not tested", habits: ["Get tested — vitamin D deficiency is very common in India"] },
      { value: "normal", label: "Yes, it was normal", summary: "tested normal", habits: ["Keep up sun exposure and re-test yearly"] },
    ],
  },

  // ─── Men's health ─────────────────────────────────────────────────────────
  men_vitality: {
    prompt: "What's been dropping?",
    options: [
      { value: "energy", label: "Energy", summary: "energy", habits: ["Fix sleep and get morning daylight — the fastest energy wins"] },
      { value: "drive", label: "Drive or libido", summary: "drive", habits: ["A big drop in libido is worth checking with a doctor, including testosterone"], supplements: ["Ashwagandha"] },
      { value: "mood", label: "Motivation and mood", summary: "motivation and mood", habits: ["Regular strength training and outdoor time lift mood and drive"] },
    ],
  },
  men_fitness: {
    prompt: "What's your goal?",
    options: [
      { value: "muscle", label: "Build muscle", summary: "building muscle", foods: ["Eat a little above maintenance with protein at every meal"], supplements: ["Creatine monohydrate"] },
      { value: "lean", label: "Lose fat, stay strong", summary: "losing fat", foods: ["A small calorie deficit with high protein to keep muscle"], supplements: ["Protein powder"] },
      { value: "fit", label: "General fitness", summary: "general fitness", habits: ["Mix strength 2–3 times a week with cardio 2 times a week"] },
    ],
  },
  men_fertility: {
    prompt: "Which fits best?",
    options: [
      { value: "trying", label: "We're trying for a baby", summary: "trying for a baby", habits: ["If it's been 12 months (6 if your partner is over 35), see a fertility doctor together"] },
      { value: "heat", label: "My work is hot or I sit for long hours", summary: "heat or long sitting", habits: ["Take standing breaks and wear loose underwear"] },
      { value: "general", label: "General reproductive health", summary: "general health", foods: ["A handful of nuts and seeds daily — pumpkin, sunflower, walnuts"] },
    ],
  },

  // ─── Women's health ───────────────────────────────────────────────────────
  women_pms: {
    prompt: "What bothers you most?",
    options: [
      { value: "cramps", label: "Cramps or pain", summary: "cramps and pain", habits: ["Gentle stretching or yoga in the days before your period"], supplements: ["Magnesium"] },
      { value: "mood", label: "Mood swings or irritability", summary: "mood swings", foods: [d("Calcium foods daily: milk, curd, ragi or til", { noDairy: "Calcium foods daily: fortified plant milk, ragi or til" })], supplements: ["Vitamin B6", "Calcium"] },
      { value: "bloat", label: "Bloating", summary: "bloating", foods: ["Cut back on salt and packaged snacks in the week before"] },
    ],
  },
  women_heavy: {
    prompt: "How do you feel during your period?",
    options: [
      { value: "dizzy", label: "Dizzy or breathless", summary: "dizzy or breathless", habits: ["Dizziness or breathlessness needs a doctor's check soon"] },
      { value: "tired", label: "Very tired for days", summary: "very tired for days", foods: ["Iron foods every day of the week, not just during your period"], supplements: ["Iron"] },
      { value: "fine", label: "Mostly okay, just heavy", summary: "mostly okay", habits: ["Track how many pads you use — share it with your doctor"] },
    ],
  },
  women_pcos: {
    prompt: "What's your main concern?",
    options: [
      { value: "cycles", label: "Irregular cycles", summary: "irregular cycles", habits: ["Track your cycle in an app to share with your doctor"], supplements: ["Inositol"] },
      { value: "weight", label: "Weight gain", summary: "weight gain", foods: ["Build meals around protein and vegetables, then add grains"] },
      { value: "skin", label: "Acne or hair growth", summary: "acne or hair growth", habits: ["Ask your doctor about a hormone check"] },
    ],
  },
  women_meno: {
    prompt: "What bothers you most?",
    options: [
      { value: "flushes", label: "Hot flushes", summary: "hot flushes", habits: ["Dress in layers and keep cold water handy"], supplements: ["Soy isoflavones"] },
      { value: "sleep", label: "Sleep", summary: "sleep", habits: ["A cool, dark bedroom and a fixed bedtime"] },
      { value: "bones", label: "Bones and joints", summary: "bones and joints", foods: [d("Three calcium servings a day: milk, curd, paneer, ragi or til", { noDairy: "Three calcium servings a day: fortified plant milk, tofu, ragi or til" })], supplements: ["Calcium + vitamin D"] },
    ],
  },

  // ─── Weight ───────────────────────────────────────────────────────────────
  weight_cravings: {
    prompt: "When do the cravings hit?",
    options: [
      { value: "evening", label: "Evenings and late night", summary: "evenings and late night", foods: ["A protein-rich evening snack around 5 pm — sprouts, curd or roasted chana"].map((t) => d(t, { noDairy: "A protein-rich evening snack around 5 pm — sprouts or roasted chana" })) },
      { value: "sweet", label: "After meals — something sweet", summary: "something sweet after meals", foods: ["Keep a small sweet option: a date, a piece of jaggery or fruit"] },
      { value: "allday", label: "All day — I graze", summary: "grazing all day", habits: ["Eat at set times and keep snacks out of sight between meals"], supplements: ["Glucomannan / psyllium fibre"] },
    ],
  },
  weight_slow: {
    prompt: "How long have you been trying?",
    options: [
      { value: "new", label: "Under 3 months", summary: "under 3 months", habits: ["Expect 0.5 kg a week — measure your waist as well as the scale"] },
      { value: "stuck", label: "Over 3 months, now stuck", summary: "stuck after 3+ months", habits: ["Track one week of food honestly — portions often creep up"] },
      { value: "yoyo", label: "I lose it, then gain it back", summary: "losing then regaining", habits: ["Choose habits you can keep for a year, not a quick diet"] },
    ],
  },
  weight_emotional: {
    prompt: "What usually triggers it?",
    options: [
      { value: "stress", label: "Stress", summary: "stress", habits: ["Have a 5-minute stress break ready: a walk, breathing or music"] },
      { value: "boredom", label: "Boredom", summary: "boredom", habits: ["Plan something to do with your hands at your usual snack time"] },
      { value: "tired", label: "Tiredness", summary: "tiredness", habits: ["Sleep 7–8 hours — tiredness makes cravings stronger"] },
    ],
  },

  // ─── Blood sugar ──────────────────────────────────────────────────────────
  sugar_crash: {
    prompt: "Which meals cause it most?",
    options: [
      { value: "lunch", label: "Lunch", summary: "after lunch", foods: ["Swap half the rice for vegetables and dal at lunch"] },
      { value: "breakfast", label: "Breakfast", summary: "after breakfast", foods: [d("A protein breakfast: besan chilla, eggs or sprouts instead of just bread or poha", { noEgg: "A protein breakfast: besan chilla, paneer or sprouts instead of just bread or poha", noDairy: "A protein breakfast: besan chilla, tofu or sprouts instead of just bread or poha" })] },
      { value: "sweets", label: "After sweets or juice", summary: "after sweets or juice", foods: ["Have sweets right after a meal, never on an empty stomach"], supplements: ["Psyllium"] },
    ],
  },
  sugar_cravings: {
    prompt: "When are the cravings strongest?",
    options: [
      { value: "after", label: "After meals", summary: "after meals", foods: ["End meals with a spoon of saunf or a few nuts instead of sweets"] },
      { value: "evening", label: "Evenings", summary: "evenings", foods: ["A filling evening snack: roasted chana, sprouts or fruit with nuts"] },
      { value: "stress", label: "When stressed or tired", summary: "when stressed or tired", habits: ["Notice the moment and try a walk or water first"] },
    ],
  },
  sugar_risk: {
    prompt: "Which fits best?",
    options: [
      { value: "pre", label: "I've been told I'm prediabetic", summary: "prediabetic", habits: ["Re-check HbA1c in 3–6 months and review with your doctor"], supplements: ["Berberine"] },
      { value: "family", label: "Diabetes runs in my family", summary: "family history", habits: ["Get your HbA1c tested yearly from age 30"] },
      { value: "meds", label: "I take diabetes medicine", summary: "on diabetes medicine", habits: ["Check with your doctor before any supplement — sugar can drop too low"] },
    ],
  },
};
