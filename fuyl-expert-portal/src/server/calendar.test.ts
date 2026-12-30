import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("./db", () => ({ connectDB: async () => {} }));
vi.mock("./crypto", () => ({ encrypt: (s: string) => s, decrypt: (s: string) => s }));
vi.mock("./env", () => ({
  env: () => ({ GOOGLE_OAUTH_CLIENT_ID: "id", GOOGLE_OAUTH_CLIENT_SECRET: "secret", APP_URL: "https://x.test", GOOGLE_CALENDAR_ID: "primary" }),
}));
const saved: unknown[] = [];
vi.mock("./models", () => ({
  SettingsModel: {
    findById: (id: string) => ({ lean: async () => (id === "google_calendar" ? { value: { refreshToken: "rt", connectedAt: "2026-12-30" } } : null) }),
    updateOne: async (_q: unknown, u: { $set: { value: unknown } }) => {
      saved.push(u.$set.value);
      return {};
    },
  },
}));

const input = { requestId: "rq1", summary: "Call", description: "Free Consultation", start: new Date("2027-01-05T05:00:00Z"), minutes: 20, attendees: ["a@x.com", "b@x.com"], meet: true };

describe("createEvent", () => {
  let calls: { url: string; body?: Record<string, unknown> }[];
  beforeEach(() => {
    calls = [];
    saved.length = 0;
    vi.resetModules();
  });
  afterEach(() => vi.unstubAllGlobals());

  function stub(meetOk: boolean) {
    vi.stubGlobal("fetch", async (url: string, init?: { body?: string }) => {
      const body = init?.body && !String(init.body).includes("grant_type") ? JSON.parse(init.body) : undefined;
      calls.push({ url, body });
      const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
      if (url.includes("oauth2.googleapis.com/token")) return json({ access_token: "at", expires_in: 3600 });
      if (url.includes("meet.googleapis.com")) return meetOk ? json({ meetingUri: "https://meet.google.com/abc-defg-hij", config: { accessType: "OPEN" } }) : json({ error: { message: "API not enabled" } }, 403);
      return json({ id: "ev1", hangoutLink: "https://meet.google.com/old-link-xyz" });
    });
  }

  it("uses an open Meet room when Google allows it", async () => {
    stub(true);
    const { createEvent } = await import("./calendar");
    const r = await createEvent(input);
    expect(r).toEqual({ eventId: "ev1", meetLink: "https://meet.google.com/abc-defg-hij" });
    const meet = calls.find((c) => c.url.includes("meet.googleapis.com"))!;
    expect(meet.body).toEqual({ config: { accessType: "OPEN", entryPointAccess: "ALL" } });
    const ev = calls.find((c) => c.url.includes("/events"))!;
    expect(ev.body?.conferenceData).toBeUndefined();
    expect(ev.body?.location).toBe("https://meet.google.com/abc-defg-hij");
    expect(saved).toContainEqual(expect.objectContaining({ ok: true }));
  });

  it("falls back to Calendar's Meet link when Google refuses", async () => {
    stub(false);
    const { createEvent } = await import("./calendar");
    const r = await createEvent(input);
    expect(r.meetLink).toBe("https://meet.google.com/old-link-xyz");
    const ev = calls.find((c) => c.url.includes("/events"))!;
    expect(ev.body?.conferenceData).toBeDefined();
    expect(saved).toContainEqual(expect.objectContaining({ ok: false, error: expect.stringContaining("API not enabled") }));
  });
});
