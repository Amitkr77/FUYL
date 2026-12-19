import "server-only";
import { createSign } from "node:crypto";
import { env } from "./env";

/**
 * Google Calendar and Meet (spec: "On Confirm the system creates a Google
 * Meet link and calendar invite"). Uses a service account with domain-wide
 * delegation acting as GOOGLE_CALENDAR_SUBJECT, so invites come from a FUYL
 * Workspace user and Meet links can be created. Without configuration,
 * admins paste a meeting link when confirming.
 */

interface ServiceKey {
  client_email: string;
  private_key: string;
}

const API = "https://www.googleapis.com/calendar/v3";
let token: { value: string; exp: number } | null = null;

function key(): ServiceKey | null {
  const raw = env().GOOGLE_SERVICE_ACCOUNT_KEY;
  if (!raw) return null;
  const json = raw.trim().startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
  const k = JSON.parse(json) as ServiceKey;
  return k.client_email && k.private_key ? k : null;
}

export const calendarConfigured = () => Boolean(env().GOOGLE_SERVICE_ACCOUNT_KEY);

const b64url = (v: string | Buffer) => Buffer.from(v).toString("base64url");

async function accessToken(): Promise<string> {
  if (token && token.exp > Date.now() + 60_000) return token.value;
  const k = key();
  if (!k) throw new Error("GOOGLE_SERVICE_ACCOUNT_KEY is not set");
  const now = Math.floor(Date.now() / 1000);
  const claims: Record<string, unknown> = {
    iss: k.client_email,
    scope: "https://www.googleapis.com/auth/calendar.events",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  };
  if (env().GOOGLE_CALENDAR_SUBJECT) claims.sub = env().GOOGLE_CALENDAR_SUBJECT;
  const unsigned = `${b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64url(JSON.stringify(claims))}`;
  const signature = createSign("RSA-SHA256").update(unsigned).sign(k.private_key);
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${b64url(signature)}` }),
    signal: AbortSignal.timeout(10_000),
  });
  const body = (await res.json()) as { access_token?: string; expires_in?: number; error_description?: string };
  if (!res.ok || !body.access_token) throw new Error(`Google auth failed: ${body.error_description ?? res.status}`);
  token = { value: body.access_token, exp: Date.now() + (body.expires_in ?? 3600) * 1000 };
  return token.value;
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  if (res.status === 204 || res.status === 410) return {} as T; // deleted, or already gone
  const json = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(`Google Calendar ${res.status}: ${json.error?.message ?? "request failed"}`);
  return json;
}

export interface CalendarEventInput {
  requestId: string;
  summary: string;
  description: string;
  start: Date;
  minutes: number;
  attendees: string[];
  meet: boolean;
}

const cal = () => encodeURIComponent(env().GOOGLE_CALENDAR_ID);

/** Create the event and invite everyone. Returns the event id and Meet link. */
export async function createEvent(e: CalendarEventInput): Promise<{ eventId: string; meetLink?: string }> {
  const end = new Date(e.start.getTime() + e.minutes * 60_000);
  const ev = await call<{ id: string; hangoutLink?: string }>("POST", `/calendars/${cal()}/events?conferenceDataVersion=1&sendUpdates=all`, {
    summary: e.summary,
    description: e.description,
    start: { dateTime: e.start.toISOString(), timeZone: "Asia/Kolkata" },
    end: { dateTime: end.toISOString(), timeZone: "Asia/Kolkata" },
    attendees: e.attendees.filter(Boolean).map((email) => ({ email })),
    guestsCanSeeOtherGuests: false,
    ...(e.meet ? { conferenceData: { createRequest: { requestId: e.requestId, conferenceSolutionKey: { type: "hangoutsMeet" } } } } : {}),
  });
  return { eventId: ev.id, meetLink: ev.hangoutLink };
}

export async function cancelEvent(eventId: string): Promise<void> {
  await call("DELETE", `/calendars/${cal()}/events/${encodeURIComponent(eventId)}?sendUpdates=all`);
}
