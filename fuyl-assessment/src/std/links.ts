import { DISCOUNT } from "./rules";

export type Medium = "report" | "whatsapp" | "email" | "pdf";

/**
 * The shop button's link: the stored discount link (FUYLASSESSMENT10, lands on
 * FUYL Complete+) with UTM tags, so each order can be counted by discount code
 * and by channel (Data, Consent and Delivery v1, "Shopify handoff").
 */
export function shopLink({ medium, campaign }: { medium: Medium; campaign?: string | null }): string {
  const url = new URL(DISCOUNT.link);
  const redirect = url.searchParams.get("redirect") ?? "/products/fuyl-complete";
  // UTM tags go on the page the visitor lands on, so Shopify attributes the session.
  const target = new URL(redirect, url.origin);
  target.searchParams.set("utm_source", "assessment");
  target.searchParams.set("utm_medium", medium);
  target.searchParams.set("utm_campaign", campaign?.trim() || "assessment");
  url.searchParams.set("redirect", `${target.pathname}${target.search}`);
  return url.toString();
}

/** Report page link (long random token; no health data or contact details in the URL). */
export const reportUrl = (appUrl: string, token: string) => `${appUrl.replace(/\/$/, "")}/report/${token}`;

/** Logged redirect to the shop, used in email, WhatsApp and PDF (the click is counted before leaving). */
export const trackedShopUrl = (appUrl: string, token: string, medium: Medium) => `${appUrl.replace(/\/$/, "")}/report/${token}/shop?m=${medium}`;

/** The free consultation booking page on the FUYL experts site. */
export const CONSULT_URL = "https://fuyl-experts.fuyl.in/book";

/**
 * Booking link with UTM tags, so bookings can be counted by channel (utm_medium: report, pdf, email or whatsapp).
 * `ref` is a report hand-off (std/share.ts): the booking page prefills the form and offers to share the report.
 */
export function consultLink(medium: Medium, ref?: string | null): string {
  const url = new URL(CONSULT_URL);
  url.searchParams.set("utm_source", "assessment");
  url.searchParams.set("utm_medium", medium);
  if (ref) url.searchParams.set("ar", ref);
  return url.toString();
}

/** Logged redirect to the booking page (the click is counted before leaving), like trackedShopUrl. */
export const trackedConsultUrl = (appUrl: string, token: string, medium: Medium) => `${appUrl.replace(/\/$/, "")}/report/${token}/consult?m=${medium}`;
