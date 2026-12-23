/**
 * Sample data for design review and local development, built relative to
 * "now" (IST) so the dashboard always looks like a live day. Deterministic:
 * the same day always produces the same data.
 *
 * Loaded into MongoDB by `npm run seed` and `npm run dev:db`.
 */
import type {
  Availability,
  CommissionPlan,
  ConsultationRequest,
  ContentItem,
  Expert,
  Goal,
  Order,
  OrderSource,
  Recommendation,
} from "@/lib/domain/types";
import { PRODUCT, STANDARD_PLAN_ID } from "@/lib/products";
import { addDays, istDate, istInstant } from "@/lib/time";

export { PRODUCT };

export interface Db {
  plans: CommissionPlan[];
  experts: Expert[];
  requests: ConsultationRequest[];
  orders: Order[];
  recommendations: Recommendation[];
  content: ContentItem[];
  seq: number;
}

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = ["Priya", "Rahul", "Meera", "Karan", "Aditi", "Vivek", "Nisha", "Sameer", "Pooja", "Arjun", "Kavya", "Rohan", "Isha", "Dev", "Tanvi", "Neel"];
const CITY = ["Pune", "Jaipur", "Surat", "Kota", "Indore", "Lucknow", "Mumbai", "Delhi", "Bengaluru", "Kochi", "Nagpur", "Chandigarh"];
const VISITORS = ["Neha J.", "Arjun D.", "Sneha K.", "Rahul V.", "Pooja R.", "Rohit M.", "Imran S.", "Anjali P.", "Farhan Q.", "Divya L.", "Manav T.", "Ritika G."];
const GOALS: Goal[] = ["energy", "gut_health", "weight", "fitness_recovery", "immunity", "skin_hair", "stress_sleep", "general_wellness"];
const LANGS = ["English", "Hindi", "English", "Hindi", "Marathi"];

const PRICE = 1349;

const weekdays = (w: Availability["weekly"]) => w;

function ananyaAvailability(today: string): Availability {
  return {
    acceptingConsultations: true,
    weekly: weekdays({
      0: [],
      1: [{ start: "10:00", end: "13:00" }, { start: "17:00", end: "19:00" }],
      2: [{ start: "10:00", end: "13:00" }],
      3: [{ start: "17:00", end: "20:00" }],
      4: [{ start: "10:00", end: "13:00" }, { start: "17:00", end: "19:00" }],
      5: [{ start: "17:00", end: "20:00" }],
      6: [{ start: "09:00", end: "11:00" }],
    }),
    overrides: [
      { id: "ov1", from: addDays(today, 6), to: addDays(today, 8), kind: "blocked", note: "travel" },
      { id: "ov2", from: addDays(today, 9), to: addDays(today, 9), kind: "extra", windows: [{ start: "10:00", end: "12:00" }] },
    ],
    rules: { slotMinutes: 20, bufferMinutes: 10, maxPerDay: 6, minNoticeHours: 12, horizonDays: 14 },
  };
}

function simpleAvailability(windows: Availability["weekly"][1]): Availability {
  return {
    acceptingConsultations: true,
    weekly: { 0: [], 1: windows, 2: windows, 3: windows, 4: windows, 5: windows, 6: [] },
    overrides: [],
    rules: { slotMinutes: 20, bufferMinutes: 10, maxPerDay: 8, minNoticeHours: 12, horizonDays: 14 },
  };
}

export function createSampleDb(now: Date): Db {
  const today = istDate(now);
  const rand = mulberry32(Number(today.replaceAll("-", "")));
  const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
  const at = (daysAgo: number, time: string) => istInstant(addDays(today, -daysAgo), time).toISOString();

  const plans: CommissionPlan[] = [
    {
      version: 1, id: STANDARD_PLAN_ID, name: "FUYL Standard", categories: [], payoutFrequency: "monthly",
      products: [
        { product: "complete", feeType: "percent", own: 10, fuylLead: 10, repeat: { kind: "same" }, codeRequired: false },
        { product: "shaker", feeType: "flat", own: 20, fuylLead: 20, repeat: { kind: "first_only" }, codeRequired: true },
      ],
      feeType: "percent", flatFee: 0, ownPercent: 10, fuylLeadPercent: 10, repeat: { kind: "same" }, customerDiscountPercent: 10, holdDays: 7, minPayout: 500,
    },
    // Earlier per-profession plans: the sample experts below are still on them.
    {
      version: 1, id: "plan-nutri", name: "Nutritionist Standard", categories: [], payoutFrequency: "monthly",
      products: [
        { product: "complete", feeType: "percent", own: 10, fuylLead: 10, repeat: { kind: "same" }, codeRequired: false },
        { product: "shaker", feeType: "flat", own: 20, fuylLead: 20, repeat: { kind: "first_only" }, codeRequired: true },
      ],
      feeType: "percent", flatFee: 0, ownPercent: 10, fuylLeadPercent: 10, repeat: { kind: "same" }, customerDiscountPercent: 10, holdDays: 7, minPayout: 500,
    },
    {
      version: 1, id: "plan-trainer", name: "Trainer Standard", categories: [], payoutFrequency: "monthly",
      products: [
        { product: "complete", feeType: "percent", own: 8, fuylLead: 8, repeat: { kind: "none_after", months: 6 }, codeRequired: false },
        { product: "shaker", feeType: "flat", own: 20, fuylLead: 20, repeat: { kind: "first_only" }, codeRequired: true },
      ],
      feeType: "percent", flatFee: 0, ownPercent: 8, fuylLeadPercent: 8, repeat: { kind: "none_after", months: 6 }, customerDiscountPercent: 10, holdDays: 7, minPayout: 500,
    },
    {
      version: 1, id: "plan-doctor", name: "Doctor · separate terms", categories: [], feeType: "flat", flatFee: 0, ownPercent: 0, fuylLeadPercent: 0,
      repeat: { kind: "same" }, customerDiscountPercent: 10, holdDays: 7, minPayout: 500,
      note: "No per-order commission. FUYL agrees a consultation fee or content honorarium with you before approval, under NMC conduct rules.",
    },
  ];

  const experts: Expert[] = [
    {
      id: "exp-ananya", fullName: "Ananya Rao", displayName: "Ananya Rao", profession: "nutritionist", status: "active",
      city: "Pune", languages: ["English", "Hindi", "Marathi"], specialisations: ["Weight management", "Gut health", "PCOS"],
      qualification: "M.Sc. Clinical Nutrition", yearsOfPractice: "5 – 10 years", practiceName: "Nourish Clinic",
      shortBio: "Clinical nutritionist helping working professionals fix energy and gut health with food-first plans.",
      instagram: "@ananya.eats", phone: "+919876500001", email: "ananya@example.com", payoutLabel: "UPI ananya@okbank", consultationsOptIn: true,
      commissionPlanId: "plan-nutri", code: "ANANYA10", refSlug: "ananya", agreementVersion: "v1.0", agreementAcceptedAt: at(40, "11:02"),
      availability: ananyaAvailability(today),
    },
    {
      id: "exp-meghna", fullName: "Meghna Nair", displayName: "Meghna Nair", profession: "dietitian", status: "active",
      city: "Kochi", languages: ["English", "Malayalam"], specialisations: ["Diabetes care", "Sports nutrition"],
      qualification: "M.Sc. Food Science and Nutrition", yearsOfPractice: "5 – 10 years",
      shortBio: "Registered dietitian helping busy professionals and athletes eat for steady energy and long-term health.",
      phone: "+919876500002", email: "meghna@example.com", payoutLabel: "UPI meghna@okaxis", consultationsOptIn: true, commissionPlanId: "plan-nutri", code: "MEGHNA10", refSlug: "meghna",
      agreementVersion: "v1.0", availability: simpleAvailability([{ start: "11:00", end: "13:00" }, { start: "18:00", end: "20:00" }]),
    },
    {
      id: "exp-kabir", fullName: "Kabir Shah", displayName: "Kabir Shah", profession: "gym_trainer", status: "active",
      city: "Mumbai", languages: ["English", "Hindi"], specialisations: ["Strength", "Fitness recovery"],
      qualification: "ACE Certified Personal Trainer", yearsOfPractice: "3 – 5 years",
      shortBio: "Strength coach. Recovery and consistency over crash plans.",
      phone: "+919876500003", email: "kabir@example.com", payoutLabel: "Bank ••••4410", consultationsOptIn: false, commissionPlanId: "plan-trainer", code: "KABIR10", refSlug: "kabir",
      agreementVersion: "v1.0",
      availability: { ...simpleAvailability([]), acceptingConsultations: false },
    },
  ];

  let seq = 1;
  const id = (p: string) => `${p}-${seq++}`;

  // --- Consultation leads for Ananya over the last 30 days -------------------
  const requests: ConsultationRequest[] = [];
  const orders: Order[] = [];
  const visitor = (name: string, goals: Goal[], language: string): ConsultationRequest["visitor"] => ({
    name, email: `${name.split(" ")[0].toLowerCase()}@example.com`, phone: `+9190000${String(seq).padStart(5, "0")}`, gender: "unspecified", goals, language,
  });

  for (let i = 0; i < 31; i++) {
    const daysAgo = 2 + Math.floor((i * 28) / 31);
    const outcome = i < 2 ? "no_show" : i < 4 ? "cancelled" : "completed";
    const r: ConsultationRequest = {
      id: id("req"),
      visitor: visitor(pick(VISITORS), [pick(GOALS)], pick(LANGS)),
      slotStart: at(daysAgo, pick(["10:30", "11:00", "17:00", "17:30", "18:00"])),
      mode: rand() < 0.8 ? "video" : "phone",
      expertId: "exp-ananya",
      status: outcome,
      createdAt: at(daysAgo + 1, "20:15"),
      cancelReason: outcome === "cancelled" ? "Visitor could not make it" : undefined,
    };
    if (outcome === "completed" && i < 28) r.recommendedAt = at(daysAgo, "19:30");
    if (outcome === "completed" && i % 2 === 0 && i < 26) {
      const oid = id("ord");
      const placed = Math.max(0, daysAgo - 2);
      orders.push({
        id: oid, storeOrderId: `FY${100230 + seq}`, expertId: "exp-ananya", customerFirstName: r.visitor.name.split(" ")[0],
        customerCity: pick(CITY), product: PRODUCT, units: 1, netValue: PRICE, source: "fuyl_lead", isRepeat: false,
        placedAt: at(placed, "13:10"), deliveredAt: placed >= 2 ? at(placed - 2, "16:00") : undefined,
        state: placed >= 2 ? "delivered" : "placed",
      });
      r.convertedOrderId = oid;
    }
    requests.push(r);
  }

  // A few named past consultations, as in the design.
  requests.push(
    { id: id("req"), visitor: visitor("Sneha K.", ["gut_health"], "English"), slotStart: at(1, "17:00"), mode: "video", expertId: "exp-ananya", status: "completed", createdAt: at(2, "09:00") },
    { id: id("req"), visitor: visitor("Pooja R.", ["weight"], "Hindi"), slotStart: at(3, "18:00"), mode: "video", expertId: "exp-ananya", status: "no_show", createdAt: at(4, "09:00"), notes: "Called twice, no answer. Sent WhatsApp." },
  );

  // Today and upcoming.
  requests.push(
    { id: id("req"), visitor: visitor("Rohit M.", ["energy"], "Hindi"), slotStart: at(0, "18:20"), mode: "video", expertId: "exp-ananya", status: "confirmed", createdAt: at(1, "10:00"), meetLink: "https://meet.google.com/abc-defg-hij" },
    { id: id("req"), visitor: visitor("Sneha K.", ["gut_health"], "English"), slotStart: at(0, "19:00"), mode: "video", expertId: "exp-ananya", status: "confirmed", createdAt: at(1, "11:00"), meetLink: "https://meet.google.com/klm-nopq-rst" },
    { id: id("req"), visitor: visitor("Imran S.", ["fitness_recovery"], "English"), slotStart: at(-1, "19:40"), mode: "phone", expertId: "exp-ananya", status: "requested", createdAt: at(0, "08:00") },
  );
  const nextMon = (() => {
    for (let d = 1; d <= 7; d++) if (new Date(`${addDays(today, d)}T00:00:00Z`).getUTCDay() === 1) return d;
    return 3;
  })();
  requests.push(
    { id: id("req"), visitor: visitor("Neha J.", ["energy"], "Hindi"), slotStart: at(-nextMon, "11:30"), mode: "video", expertId: "exp-ananya", status: "requested", createdAt: at(0, "09:40") },
    { id: id("req"), visitor: visitor("Arjun D.", ["fitness_recovery"], "English"), slotStart: at(-nextMon, "10:30"), mode: "video", expertId: "exp-ananya", status: "confirmed", createdAt: at(0, "07:10"), meetLink: "https://meet.google.com/uvw-xyza-bcd" },
    { id: id("req"), visitor: visitor("Divya L.", ["stress_sleep"], "English"), slotStart: at(-nextMon, "17:00"), mode: "video", expertId: "exp-ananya", status: "confirmed", createdAt: at(0, "06:30"), meetLink: "https://meet.google.com/efg-hijk-lmn" },
  );

  // --- Own-client orders (code and link) over the last 45 days -----------------
  const todays: [string, string, OrderSource, string][] = [
    ["Priya", "Pune", "code", "17:42"],
    ["Rahul", "Jaipur", "fuyl_lead", "13:10"],
    ["Meera", "Surat", "link", "09:05"],
  ];
  for (const [name, city, source, time] of todays) {
    orders.push({ id: id("ord"), storeOrderId: `FY${100230 + seq}`, expertId: "exp-ananya", customerFirstName: name, customerCity: city, product: PRODUCT, units: 1, netValue: PRICE, source, isRepeat: false, placedAt: at(0, time), state: "placed" });
  }
  for (let daysAgo = 1; daysAgo <= 45; daysAgo++) {
    const n = Math.floor(rand() * 4);
    for (let k = 0; k < n; k++) {
      const units = rand() < 0.15 ? 2 : 1;
      const delivered = daysAgo >= 3;
      orders.push({
        id: id("ord"), storeOrderId: `FY${100230 + seq}`, expertId: "exp-ananya", customerFirstName: pick(FIRST), customerCity: pick(CITY),
        product: PRODUCT, units, netValue: PRICE * units, source: rand() < 0.6 ? "code" : "link", isRepeat: rand() < 0.2,
        placedAt: at(daysAgo, pick(["09:20", "12:45", "15:30", "18:10", "21:05"])),
        deliveredAt: delivered ? at(daysAgo - 3, "15:00") : undefined,
        state: delivered ? (rand() < 0.04 ? "returned" : "delivered") : "placed",
      });
    }
  }
  // Commission approved by the end of last month went out in last month's payout.
  const lastMonthEnd = addDays(`${today.slice(0, 7)}-01`, -1);
  for (const o of orders) {
    if (o.state === "delivered" && o.deliveredAt && addDays(istDate(o.deliveredAt), plans[0].holdDays) <= lastMonthEnd) {
      o.paidOutIn = `payout-${lastMonthEnd.slice(0, 7)}`;
    }
  }

  const recommendations: Recommendation[] = [
    { id: id("rec"), expertId: "exp-ananya", clientName: "Sunita S.", phone: "+919800004411", product: PRODUCT, sentAt: at(1, "18:00"), status: "ordered" },
    { id: id("rec"), expertId: "exp-ananya", clientName: "Vikram P.", phone: "+919800001290", product: PRODUCT, sentAt: at(2, "12:00"), status: "opened" },
    { id: id("rec"), expertId: "exp-ananya", clientName: "Farah A.", phone: "+919800007781", product: PRODUCT, sentAt: at(3, "16:30"), status: "sent" },
  ];

  const content: ContentItem[] = [
    { id: id("cnt"), expertId: "exp-ananya", type: "video", title: "Why your 4 pm slump isn't about willpower", caption: "Three food habits that flatten the afternoon crash.", tags: ["Energy", "Myth-busting"], permissions: { website: true, instagram: true, ads: false }, status: "published", publishedWhere: "FUYL Instagram · Reel", submittedAt: at(12, "10:00") },
    { id: id("cnt"), expertId: "exp-ananya", type: "tip", title: "Fibre before caffeine", caption: "A morning ritual for steadier digestion.", tags: ["Gut health", "Morning ritual"], permissions: { website: true, instagram: true, ads: true }, status: "in_review", submittedAt: at(2, "09:30") },
    { id: id("cnt"), expertId: "exp-ananya", type: "testimonial", title: "What I tell clients about Complete+", caption: "My honest take after 3 months.", tags: ["Ingredient explainer"], permissions: { website: true, instagram: false, ads: false }, status: "changes_requested", adminComment: "Please add the paid-partner disclosure in the first line of the caption.", submittedAt: at(5, "14:00") },
  ];

  return { plans, experts, requests, orders, recommendations, content, seq };
}
