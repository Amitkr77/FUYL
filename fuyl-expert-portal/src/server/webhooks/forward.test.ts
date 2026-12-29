import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { forwardWhatsAppWebhook } = await import("./forward");

describe("forwardWhatsAppWebhook", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sends Meta's body and signature unchanged", async () => {
    const fetch = vi.fn(async () => new Response("OK"));
    vi.stubGlobal("fetch", fetch);
    const raw = '{"object":"whatsapp_business_account","entry":[]}';
    expect(await forwardWhatsAppWebhook("https://assess.fuyl.in/api/whatsapp/webhook", raw, "sha256=abc")).toBe(true);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://assess.fuyl.in/api/whatsapp/webhook");
    expect(init.body).toBe(raw);
    expect((init.headers as Record<string, string>)["x-hub-signature-256"]).toBe("sha256=abc");
  });

  it("never throws when the other app is down", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("ECONNREFUSED"); }));
    expect(await forwardWhatsAppWebhook("https://assess.fuyl.in/api/whatsapp/webhook", "{}", "sha256=abc")).toBe(false);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 401 })));
    expect(await forwardWhatsAppWebhook("https://assess.fuyl.in/api/whatsapp/webhook", "{}", "sha256=abc")).toBe(false);
  });
});
