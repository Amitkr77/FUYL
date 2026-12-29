/**
 * "How it works": the starting questions and answers, and the {tokens} the
 * FUYL team can use in them so the numbers always match the expert's terms.
 */

export const GUIDE_TOKENS = ["rate", "discount", "holdDays", "minPayout", "payoutDay", "tdsPercent", "tdsThreshold"] as const;
export type GuideToken = (typeof GUIDE_TOKENS)[number];

/** Replace {rate}, {discount} … with the expert's own numbers; unknown tokens are left as written. */
export function fillTokens(text: string, values: Partial<Record<GuideToken, string>>): string {
  return text.replace(/\{(\w+)\}/g, (all, k: string) => values[k as GuideToken] ?? all);
}

/** Written from the rules as they are; the FUYL team edits them in Admin → How it works. */
export const DEFAULT_FAQ: { title: string; body: string }[] = [
  {
    title: "What if my customer forgets to use my code?",
    body: "Ask them to apply your code at checkout: it gives them {discount} off and tells FUYL the order is yours. An order without your code doesn't count for you. The exception is a customer FUYL sent you through a Free Consultation: their orders count for 30 days, matched by their phone number or email, code or no code.",
  },
  {
    title: "How long do I keep earning from one customer?",
    body: "For as long as they keep ordering with your code. You earn {rate} on every box, the first one and every reorder after it.",
  },
  {
    title: "Do I have to offer free consultations?",
    body: "No, they're optional. If you offer them, FUYL books website visitors who ask for advice into a slot that suits you, and you give a free 20-minute consultation. You can switch them on or off later from your profile.",
  },
  {
    title: "Does the customer's discount reduce my commission?",
    body: "No. A fixed amount per box stays the same whatever the customer pays. If you're paid a share (%), it's worked out on the box price before the customer's discount.",
  },
  {
    title: "When will I be paid?",
    body: "Once a month, around the {payoutDay} of the month. Commission counts once the box is delivered and the {holdDays}-day return window has passed; returned, refunded or cancelled orders don't earn. FUYL pays when you've reached {minPayout}; less carries over to the next month. {tdsPercent} TDS is deducted once your commission passes {tdsThreshold} in a financial year.",
  },
];

/** "https://youtu.be/ID", "…/watch?v=ID", "…/shorts/ID" or "…/embed/ID" → the embed URL, or null. */
export function youtubeEmbed(url: string): string | null {
  try {
    const u = new URL(url.trim());
    const host = u.hostname.replace(/^www\.|^m\./, "");
    let id: string | null = null;
    if (host === "youtu.be") id = u.pathname.slice(1);
    else if (host === "youtube.com" || host === "youtube-nocookie.com") {
      id = u.searchParams.get("v") ?? (/^\/(?:embed|shorts|live)\/([\w-]+)/.exec(u.pathname)?.[1] ?? null);
    }
    return id && /^[\w-]{6,20}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
  } catch {
    return null;
  }
}

export const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th"}`;
