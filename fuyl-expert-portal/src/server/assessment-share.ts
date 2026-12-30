import "server-only";
import { env } from "./env";

/**
 * The visitor's FUYL Wellness Report, from the assessment app (server to
 * server, with PARTNER_API_SECRET). The booking page gets a hand-off reference
 * (?ar=…) from the report's "Book a Free Consultation" button, or matches the
 * visitor's verified phone; the report is attached only when they agree.
 * Nothing here ever sees the report's own link.
 */

export const REF_RE = /^[A-Za-z0-9_-]{32,64}$/;

const TIMEOUT_MS = 6000;

let warned = false;

/** The shared secret, or null when linking is off. A value under 32 characters is ignored (logged once), not fatal. */
function partnerSecret(): string | null {
  const s = env().PARTNER_API_SECRET;
  if (!s) return null;
  if (s.length < 32) {
    if (!warned) console.warn(`[assessment] PARTNER_API_SECRET is ${s.length} characters; it needs at least 32 (the same value as the assessment). Reports aren't linked until it's fixed.`);
    warned = true;
    return null;
  }
  return s;
}

export const linkingOn = () => partnerSecret() !== null;

type Call<T> = { ok: true; data: T } | { ok: false; status: number };

async function call<T>(path: string, init?: { method?: "GET" | "POST"; body?: unknown }): Promise<Call<T>> {
  const secret = partnerSecret();
  if (!secret) return { ok: false, status: 503 };
  try {
    const res = await fetch(new URL(path, env().ASSESSMENT_URL), {
      method: init?.method ?? "GET",
      headers: { Authorization: `Bearer ${secret}`, ...(init?.body ? { "Content-Type": "application/json" } : {}) },
      body: init?.body ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      if (res.status >= 500 || res.status === 401) console.warn(`[assessment] ${path.split("?")[0]} answered ${res.status}`);
      return { ok: false, status: res.status };
    }
    return { ok: true, data: (await res.json()) as T };
  } catch (err) {
    console.warn(`[assessment] ${path.split("?")[0]} failed:`, err instanceof Error ? err.message : err);
    return { ok: false, status: 0 };
  }
}

export interface Handoff {
  name: string;
  email: string;
  /** 10 digits, as the booking form takes it. */
  phone: string;
  takenAt: string;
  wellness: number;
  band: string;
}

/** Prefill for the booking form, from the report's "Book a Free Consultation" button. */
export async function getHandoff(ref: string): Promise<Handoff | null> {
  if (!linkingOn() || !REF_RE.test(ref)) return null;
  const r = await call<Handoff>(`/api/partner/handoff?ref=${encodeURIComponent(ref)}`);
  return r.ok ? { name: r.data.name, email: r.data.email, phone: r.data.phone, takenAt: r.data.takenAt, wellness: r.data.wellness, band: r.data.band } : null;
}

export interface PhoneMatch {
  ref: string;
  takenAt: string;
  wellness: number;
  band: string;
}

/** The most recent report for a phone number the visitor has just verified. Nothing is shared until they agree. */
export async function matchByPhone(e164: string): Promise<PhoneMatch | null> {
  if (!linkingOn()) return null;
  const r = await call<PhoneMatch>("/api/partner/match", { method: "POST", body: { phone: e164 } });
  return r.ok && REF_RE.test(r.data.ref) ? { ref: r.data.ref, takenAt: r.data.takenAt, wellness: r.data.wellness, band: r.data.band } : null;
}

/** The visitor agreed: attach their report to this booking. */
export async function shareWithBooking(ref: string, bookingId: string, slotStart: Date): Promise<{ takenAt: string; wellness: number } | null> {
  if (!linkingOn() || !REF_RE.test(ref)) return null;
  const r = await call<{ takenAt: string; wellness: number }>("/api/partner/share", { method: "POST", body: { ref, bookingId, slotStart: slotStart.toISOString() } });
  return r.ok ? { takenAt: r.data.takenAt, wellness: r.data.wellness } : null;
}

export interface AssessmentSummary {
  firstName: string;
  takenAt: string;
  sharedAt?: string;
  wellness: number;
  band: string;
  bmi: { value: number; band: string } | null;
  profile: { ageBand?: string; gender?: string; diet?: string };
  pillars: { name: string; score: number; band: string }[];
  focus: { name: string; concerns: { name: string; why: string; food: string[]; lifestyle: string[]; doctorNote?: string }[] }[];
  safety: { pregnancy: "pregnant" | "breastfeeding" | null; conditions: string[] };
  currentSupplements: string[];
  somethingElse?: string;
}

export type SummaryState = { state: "ok"; summary: AssessmentSummary } | { state: "withdrawn" | "not_shared" | "unavailable" };

/** What the assigned expert sees. "withdrawn": the visitor deleted their data, or asked to. */
export async function getAssessmentSummary(bookingId: string): Promise<SummaryState> {
  const r = await call<{ summary: AssessmentSummary }>(`/api/partner/summary?booking=${encodeURIComponent(bookingId)}`);
  if (r.ok) return { state: "ok", summary: r.data.summary };
  return { state: r.status === 410 ? "withdrawn" : r.status === 404 ? "not_shared" : "unavailable" };
}

/** A full-report link that works for a few minutes; the assessment logs who opened it. */
export async function getReportLink(bookingId: string, viewer: string): Promise<string | null> {
  const r = await call<{ url: string }>("/api/partner/report-link", { method: "POST", body: { bookingId, viewer } });
  if (!r.ok) return null;
  try {
    const url = new URL(r.data.url);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}
