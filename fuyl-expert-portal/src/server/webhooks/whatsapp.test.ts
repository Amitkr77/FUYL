import { beforeEach, describe, expect, it, vi } from "vitest";

const notes: Record<string, Record<string, unknown>>[] = [];
const seen = new Set<string>();
const notify = vi.fn(async () => ({ status: "logged" as const }));

vi.mock("server-only", () => ({}));
vi.mock("../db", () => ({ connectDB: async () => {} }));
vi.mock("../env", () => ({ env: () => ({ WHATSAPP_PHONE_NUMBER_ID: "111", APP_URL: "https://x.test" }) }));
vi.mock("../settings", () => ({ getSettings: async () => ({ supportEmail: "admin@fuyl.in" }) }));
vi.mock("../messaging", () => ({ notify: (...a: unknown[]) => notify(...(a as [])) }));
vi.mock("../broadcasts", () => ({ applyBroadcastStatus: async () => false, recordOptOut: async () => false }));
vi.mock("./verify", () => ({
  firstDelivery: async (id: string) => (seen.has(id) ? false : (seen.add(id), true)),
  forgetDelivery: async (id: string) => void seen.delete(id),
}));
vi.mock("../models", () => {
  const match = (doc: Record<string, unknown>, q: Record<string, unknown>) =>
    Object.entries(q).every(([k, v]) => (v && typeof v === "object" && "$ne" in v ? doc[k] !== (v as { $ne: unknown }).$ne : doc[k] === v));
  return {
    NotificationModel: {
      updateOne: async (q: Record<string, unknown>, u: { $set: Record<string, unknown> }) => {
        const doc = notes.map((n) => n.doc).find((d) => match(d, q));
        if (doc) Object.assign(doc, u.$set);
        return { matchedCount: doc ? 1 : 0 };
      },
      create: async (doc: Record<string, unknown>) => notes.push({ doc }),
    },
  };
});

const { handleWhatsApp, messageText } = await import("./whatsapp");

const wrap = (value: Record<string, unknown>, phone = "111") => ({
  object: "whatsapp_business_account",
  entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: phone }, ...value } }] }],
});

describe("WhatsApp webhook", () => {
  beforeEach(() => {
    notes.length = 0;
    seen.clear();
    notify.mockClear();
    notes.push({ doc: { _id: "ntf-1", providerId: "wamid.A", status: "sent", attempts: 1 } });
  });

  it("records delivered then read, and never steps read back", async () => {
    await handleWhatsApp(wrap({ statuses: [{ id: "wamid.A", status: "read", timestamp: "1766400000" }] }));
    await handleWhatsApp(wrap({ statuses: [{ id: "wamid.A", status: "delivered", timestamp: "1766399990" }] }));
    expect(notes[0].doc).toMatchObject({ delivery: "read" });
  });

  it("marks a Meta failure as failed and stops automatic retries", async () => {
    await handleWhatsApp(wrap({ statuses: [{ id: "wamid.A", status: "failed", errors: [{ code: 131026, title: "Message undeliverable" }] }] }));
    expect(notes[0].doc).toMatchObject({ status: "failed", attempts: 3 });
    expect(String(notes[0].doc.error)).toContain("Message undeliverable");
  });

  it("stores a reply once and emails support", async () => {
    const body = wrap({ contacts: [{ wa_id: "919800000001", profile: { name: "Divya" } }], messages: [{ id: "wamid.R", from: "919800000001", type: "text", text: { body: "Is my call still on?" } }] });
    expect(await handleWhatsApp(body)).toEqual({ statuses: 0, messages: 1, forward: false });
    expect(await handleWhatsApp(body)).toEqual({ statuses: 0, messages: 0, forward: false });
    expect(notes[1].doc).toMatchObject({ status: "received", recipient: "+919800000001", text: "Is my call still on?", senderName: "Divya" });
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls[0]).toContain("admin@fuyl.in");
  });

  it("ignores events for another phone number (and passes them on)", async () => {
    const r = await handleWhatsApp(wrap({ statuses: [{ id: "wamid.A", status: "read" }] }, "999"));
    expect(notes[0].doc.delivery).toBeUndefined();
    expect(r.forward).toBe(true);
  });

  it("passes on statuses for messages another app sent, but not its own", async () => {
    expect((await handleWhatsApp(wrap({ statuses: [{ id: "wamid.A", status: "delivered" }] }))).forward).toBe(false);
    expect((await handleWhatsApp(wrap({ statuses: [{ id: "wamid.A", status: "sent" }] }))).forward).toBe(false);
    expect((await handleWhatsApp(wrap({ statuses: [{ id: "wamid.REPORT", status: "sent" }] }))).forward).toBe(false);
    expect((await handleWhatsApp(wrap({ statuses: [{ id: "wamid.REPORT", status: "delivered" }] }))).forward).toBe(true);
    expect((await handleWhatsApp(wrap({ statuses: [{ id: "wamid.REPORT", status: "failed", errors: [{ code: 131026 }] }] }))).forward).toBe(true);
  });

  it("passes on template review results", async () => {
    const body = { object: "whatsapp_business_account", entry: [{ changes: [{ field: "message_template_status_update", value: { event: "APPROVED", message_template_name: "fuyl_wellness_report" } }] }] };
    expect(await handleWhatsApp(body as never)).toEqual({ statuses: 0, messages: 0, forward: true });
  });

  it("turns button and media messages into readable text", () => {
    expect(messageText({ type: "button", button: { text: "Yes" } })).toBe("Yes");
    expect(messageText({ type: "image" })).toBe("[image]");
  });
});
