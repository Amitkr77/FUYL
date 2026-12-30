import "server-only";
import { createSign } from "node:crypto";
import { decrypt, encrypt } from "./crypto";
import { connectDB } from "./db";
import { env } from "./env";
import { SettingsModel } from "./models";

/**
 * Google Calendar and Meet (spec: "On Confirm the system creates a Google
 * Meet link and calendar invite"). Two ways to connect:
 *
 * 1. Connected Google account (OAuth): a super admin clicks "Connect Google
 *    account" in Admin → Settings. Events are created on that account's
 *    calendar, with a Meet link. Needs GOOGLE_OAUTH_CLIENT_ID/SECRET.
 * 2. Service account with domain-wide delegation acting as
 *    GOOGLE_CALENDAR_SUBJECT (Google Workspace only). Takes precedence.
 *
 * Without either, admins paste a meeting link when confirming.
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

/* ------------------------- Connected Google account ----------------------- */

const CONNECTION_ID = "google_calendar";
const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.events";
/** Lets FUYL create Meet rooms with open access, so the customer and the expert can each join without waiting to be let in. */
const MEET_SCOPE = "https://www.googleapis.com/auth/meetings.space.created";
const SCOPES = `openid email ${CALENDAR_SCOPE} ${MEET_SCOPE}`;
const MEET_STATUS_ID = "meet_open_rooms";

interface Connection {
  refreshToken: string; // encrypted
  email?: string;
  connectedAt: string;
  connectedBy: string;
  /** Google granted the Meet permission at connect time. */
  meetOpen?: boolean;
}

export const oauthConfigured = () => Boolean(env().GOOGLE_OAUTH_CLIENT_ID && env().GOOGLE_OAUTH_CLIENT_SECRET);
export const oauthRedirectUri = () => `${env().APP_URL.replace(/\/$/, "")}/api/google/callback`;

async function connection(): Promise<Connection | null> {
  await connectDB();
  const doc = await SettingsModel.findById(CONNECTION_ID).lean();
  const v = doc?.value as Partial<Connection> | undefined;
  return v?.refreshToken ? (v as Connection) : null;
}

export type CalendarStatus =
  | { mode: "service_account"; meet?: MeetRoomStatus }
  | { mode: "oauth"; email?: string; connectedAt: string; meetOpen: boolean; meet?: MeetRoomStatus }
  | { mode: "none"; canConnect: boolean };

/** How Meet links are made right now, for Admin → Settings. */
export async function calendarStatus(): Promise<CalendarStatus> {
  if (key()) return { mode: "service_account", meet: await meetStatus() };
  const c = oauthConfigured() ? await connection() : null;
  if (c) return { mode: "oauth", email: c.email, connectedAt: c.connectedAt, meetOpen: Boolean(c.meetOpen), meet: await meetStatus() };
  return { mode: "none", canConnect: oauthConfigured() };
}

/** True when confirming a consultation can create the event and Meet link itself. */
export async function calendarReady(): Promise<boolean> {
  return (await calendarStatus()).mode !== "none";
}

/** Google's consent screen. `state` ties the answer to this browser. */
export function googleAuthUrl(state: string): string {
  const q = new URLSearchParams({
    client_id: env().GOOGLE_OAUTH_CLIENT_ID ?? "",
    redirect_uri: oauthRedirectUri(),
    response_type: "code",
    scope: SCOPES,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

async function tokenRequest(params: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env().GOOGLE_OAUTH_CLIENT_ID ?? "", client_secret: env().GOOGLE_OAUTH_CLIENT_SECRET ?? "", ...params }),
    signal: AbortSignal.timeout(10_000),
  });
  const body = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    id_token?: string;
    scope?: string;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !body.access_token) throw new Error(`Google sign-in failed: ${body.error_description ?? body.error ?? res.status}`);
  return body;
}

/** Finish the consent flow: swap the code for a refresh token and keep it, encrypted. */
export async function connectGoogle(code: string, adminId: string): Promise<{ email?: string }> {
  const t = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: oauthRedirectUri() });
  if (!t.refresh_token) throw new Error("Google didn't return a refresh token. Remove FUYL's access at myaccount.google.com/permissions and connect again.");
  if (!t.scope?.includes("calendar.events")) throw new Error("Calendar access wasn't granted. Connect again and tick the calendar permission.");
  // The id_token came straight from Google's token endpoint over TLS, so its payload can be read without checking the signature.
  let email: string | undefined;
  try {
    email = (JSON.parse(Buffer.from(t.id_token?.split(".")[1] ?? "", "base64url").toString("utf8")) as { email?: string }).email;
  } catch {
    email = undefined;
  }
  const value: Connection = { refreshToken: encrypt(t.refresh_token), email, connectedAt: new Date().toISOString(), connectedBy: adminId, meetOpen: t.scope.includes(MEET_SCOPE) };
  await connectDB();
  await SettingsModel.updateOne({ _id: CONNECTION_ID }, { $set: { value, updatedAt: new Date(), updatedBy: adminId } }, { upsert: true });
  oauthToken = { value: t.access_token!, exp: Date.now() + (t.expires_in ?? 3600) * 1000 };
  return { email };
}

/** Forget the connected account and revoke FUYL's access at Google. */
export async function disconnectGoogle(): Promise<{ email?: string } | null> {
  const c = await connection();
  if (!c) return null;
  await SettingsModel.deleteOne({ _id: CONNECTION_ID });
  oauthToken = null;
  await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(decrypt(c.refreshToken))}`, { method: "POST", signal: AbortSignal.timeout(10_000) }).catch(
    (err) => console.error("[calendar] revoke failed", err),
  );
  return { email: c.email };
}

let oauthToken: { value: string; exp: number } | null = null;

async function oauthAccessToken(): Promise<string> {
  if (oauthToken && oauthToken.exp > Date.now() + 60_000) return oauthToken.value;
  const c = await connection();
  if (!c) throw new Error("No Google account is connected");
  const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: decrypt(c.refreshToken) });
  oauthToken = { value: t.access_token!, exp: Date.now() + (t.expires_in ?? 3600) * 1000 };
  return oauthToken.value;
}

/* ----------------------------- Service account ---------------------------- */

const b64url = (v: string | Buffer) => Buffer.from(v).toString("base64url");

async function accessToken(): Promise<string> {
  const k = key();
  if (!k) return oauthAccessToken();
  if (token && token.exp > Date.now() + 60_000) return token.value;
  const now = Math.floor(Date.now() / 1000);
  const claims: Record<string, unknown> = {
    iss: k.client_email,
    scope: `${CALENDAR_SCOPE} ${MEET_SCOPE}`,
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
  /** A meeting link FUYL pasted, shown as the event's location. */
  location?: string;
}

/** The service account uses GOOGLE_CALENDAR_ID; a connected account uses its own main calendar. */
const cal = () => encodeURIComponent(key() ? env().GOOGLE_CALENDAR_ID : "primary");

/* ------------------------------ Open Meet rooms --------------------------- */

export interface MeetRoomStatus {
  ok: boolean;
  at: string;
  error?: string;
}

async function meetStatus(): Promise<MeetRoomStatus | undefined> {
  await connectDB();
  return (await SettingsModel.findById(MEET_STATUS_ID).lean())?.value as MeetRoomStatus | undefined;
}

async function saveMeetStatus(s: MeetRoomStatus) {
  await SettingsModel.updateOne({ _id: MEET_STATUS_ID }, { $set: { value: s, updatedAt: new Date() } }, { upsert: true }).catch(() => {});
}

/** A Meet room anyone with the link can join straight away, without knocking or waiting for someone to let them in. */
export async function createOpenMeetRoom(): Promise<string> {
  const res = await fetch("https://meet.googleapis.com/v2/spaces", {
    method: "POST",
    headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" },
    body: JSON.stringify({ config: { accessType: "OPEN", entryPointAccess: "ALL" } }),
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => ({}))) as { meetingUri?: string; config?: { accessType?: string }; error?: { message?: string } };
  if (!res.ok || !json.meetingUri) throw new Error(`Google Meet ${res.status}: ${json.error?.message ?? "no meeting link returned"}`);
  if (json.config?.accessType && json.config.accessType !== "OPEN") throw new Error(`Google made the room ${json.config.accessType.toLowerCase()}, not open. Check the Meet settings in the Google Workspace admin console.`);
  return json.meetingUri;
}

/** Create the event and invite everyone. Returns the event id and Meet link. */
export async function createEvent(e: CalendarEventInput): Promise<{ eventId: string; meetLink?: string }> {
  const end = new Date(e.start.getTime() + e.minutes * 60_000);
  // Prefer an open room, so neither person waits to be let in. If Google refuses, fall back to Calendar's own Meet link.
  let room: string | undefined;
  if (e.meet) {
    try {
      room = await createOpenMeetRoom();
      await saveMeetStatus({ ok: true, at: new Date().toISOString() });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("[calendar] open Meet room failed, using Calendar's Meet link", msg);
      await saveMeetStatus({ ok: false, at: new Date().toISOString(), error: msg.slice(0, 300) });
    }
  }
  if (room) {
    const ev = await call<{ id: string }>("POST", `/calendars/${cal()}/events?sendUpdates=all`, {
      summary: e.summary,
      description: `${e.description}\n\nJoin on Google Meet: ${room}`,
      start: { dateTime: e.start.toISOString(), timeZone: "Asia/Kolkata" },
      end: { dateTime: end.toISOString(), timeZone: "Asia/Kolkata" },
      attendees: e.attendees.filter(Boolean).map((email) => ({ email })),
      location: room,
      guestsCanSeeOtherGuests: false,
    });
    return { eventId: ev.id, meetLink: room };
  }
  const ev = await call<{ id: string; hangoutLink?: string }>("POST", `/calendars/${cal()}/events?conferenceDataVersion=1&sendUpdates=all`, {
    summary: e.summary,
    description: e.description,
    start: { dateTime: e.start.toISOString(), timeZone: "Asia/Kolkata" },
    end: { dateTime: end.toISOString(), timeZone: "Asia/Kolkata" },
    attendees: e.attendees.filter(Boolean).map((email) => ({ email })),
    ...(e.location ? { location: e.location } : {}),
    guestsCanSeeOtherGuests: false,
    ...(e.meet ? { conferenceData: { createRequest: { requestId: e.requestId, conferenceSolutionKey: { type: "hangoutsMeet" } } } } : {}),
  });
  return { eventId: ev.id, meetLink: ev.hangoutLink };
}

export async function cancelEvent(eventId: string): Promise<void> {
  await call("DELETE", `/calendars/${cal()}/events/${encodeURIComponent(eventId)}?sendUpdates=all`);
}
