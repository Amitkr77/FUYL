import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { checkApiRequest } from "@/lib/botGuard";
import { TEMPLATE_BODY, cleanParam, templateDefinition, templateMessage, validSignature, waNumber } from "@/lib/whatsapp/meta";
import { CONSULT_URL, consultLink, trackedConsultUrl } from "@/std/links";

/** WhatsApp (Meta Cloud API): template, message, webhook signature, stored secrets and the send step. */

describe("template and message", () => {
  it("defines a Utility template with the PDF header, two body values and a report button", () => {
    const d = templateDefinition({ name: "fuyl_wellness_report", language: "en", appUrl: "https://assess.fuyl.in/", headerHandle: "4::aGFuZGxl" });
    expect(d.category).toBe("UTILITY");
    expect(d.components[0]).toEqual({ type: "HEADER", format: "DOCUMENT", example: { header_handle: ["4::aGFuZGxl"] } });
    expect(d.components[1]).toMatchObject({ type: "BODY", text: TEMPLATE_BODY, example: { body_text: [["Priya", "72"]] } });
    // Meta rejects a body that starts or ends with a value.
    expect(TEMPLATE_BODY.startsWith("{{")).toBe(false);
    expect(TEMPLATE_BODY.endsWith("}}")).toBe(false);
    const button = (d.components[3] as { buttons: { url: string; example: string[] }[] }).buttons[0];
    expect(button.url).toBe("https://assess.fuyl.in/report/{{1}}");
    expect(button.example[0]).toMatch(/^https:\/\/assess\.fuyl\.in\/report\/\S+$/);
  });

  it("fills the per-report message", () => {
    const m = templateMessage({ to: "+91 98765 43210", template: "fuyl_wellness_report", language: "en", name: "  Priya\n Sharma ", score: 71.6, token: "tok_123", mediaId: "m1", filename: "r.pdf" });
    expect(m.to).toBe("919876543210");
    expect(m.template.language).toEqual({ code: "en" });
    expect(m.template.components).toEqual([
      { type: "header", parameters: [{ type: "document", document: { id: "m1", filename: "r.pdf" } }] },
      { type: "body", parameters: [{ type: "text", text: "Priya Sharma" }, { type: "text", text: "72" }] },
      { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: "tok_123" }] },
    ]);
  });

  it("cleans body values Meta would reject", () => {
    expect(cleanParam("a\tb\n\nc     d", "x")).toBe("a b c d");
    expect(cleanParam("   ", "there")).toBe("there");
    expect(waNumber("+44 7700-900123")).toBe("447700900123");
  });
});

describe("webhook signature", () => {
  const body = JSON.stringify({ object: "whatsapp_business_account", entry: [] });
  const sign = (b: string, secret: string) => `sha256=${createHmac("sha256", secret).update(b).digest("hex")}`;

  it("accepts Meta's signature and rejects anything else", () => {
    expect(validSignature(body, sign(body, "app-secret"), "app-secret")).toBe(true);
    expect(validSignature(body, sign(body, "other"), "app-secret")).toBe(false);
    expect(validSignature(`${body} `, sign(body, "app-secret"), "app-secret")).toBe(false);
    expect(validSignature(body, null, "app-secret")).toBe(false);
    expect(validSignature(body, "sha1=abc", "app-secret")).toBe(false);
  });

  it("lets Meta's server-to-server POST through the API filter", () => {
    const facts = { method: "POST", userAgent: "facebookexternalua", origin: null, referer: null, host: "assess.fuyl.in", allowAutomation: false };
    expect(checkApiRequest({ ...facts, path: "/api/whatsapp/webhook" }).ok).toBe(true);
    expect(checkApiRequest({ ...facts, path: "/api/std/submit" }).ok).toBe(false);
  });
});

describe("stored secrets", () => {
  const secret = "s".repeat(40);
  it("round-trips and never stores the plain value", () => {
    const enc = encryptSecret("EAAG-token-1234", secret);
    expect(enc).not.toContain("EAAG");
    expect(decryptSecret(enc, secret)).toBe("EAAG-token-1234");
    expect(encryptSecret("EAAG-token-1234", secret)).not.toBe(enc); // fresh IV each time
  });
  it("returns null for another SESSION_SECRET or a damaged value", () => {
    const enc = encryptSecret("EAAG-token-1234", secret);
    expect(decryptSecret(enc, "t".repeat(40))).toBeNull();
    expect(decryptSecret(`${enc.slice(0, -2)}xx`, secret)).toBeNull();
    expect(decryptSecret("not-a-secret", secret)).toBeNull();
  });
});

describe("consultation link", () => {
  it("goes to the experts booking page, tagged by channel", () => {
    expect(consultLink("pdf")).toBe(`${CONSULT_URL}?utm_source=assessment&utm_medium=pdf`);
    expect(consultLink("pdf")).toBe("https://fuyl-experts.fuyl.in/book?utm_source=assessment&utm_medium=pdf");
    expect(consultLink("email")).toContain("utm_medium=email");
    expect(trackedConsultUrl("https://assess.fuyl.in/", "tok", "pdf")).toBe("https://assess.fuyl.in/report/tok/consult?m=pdf");
  });
});

describe("sendWhatsApp", () => {
  const config = {
    enabled: true,
    businessPhone: "+91 92747 87827",
    phoneNumberId: "1065",
    wabaId: "1022",
    appId: "99",
    apiVersion: "v26.0",
    templateName: "fuyl_wellness_report",
    templateLanguage: "en",
    accessToken: "EAAG-token",
    verifyToken: "v",
    unreadable: [],
  };
  const msg = { to: "+919876543210", name: "Priya", score: 72, token: "tok_abc", pdf: { filename: "FUYL-Wellness-Report.pdf", content: Buffer.from("%PDF-1.4") } };
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  async function load(c: Partial<typeof config>) {
    vi.resetModules();
    vi.doMock("@/lib/whatsapp/settings", async (orig) => ({ ...(await orig<typeof import("@/lib/whatsapp/settings")>()), getWhatsAppConfig: async () => ({ ...config, ...c }) }));
    return (await import("@/lib/whatsapp/send")).sendWhatsApp;
  }
  beforeEach(() => vi.unstubAllGlobals());
  afterEach(() => vi.doUnmock("@/lib/whatsapp/settings"));

  it("only logs while sending is off or details are missing", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect(await (await load({ enabled: false }))(msg)).toEqual({ status: "logged" });
    expect(await (await load({ accessToken: undefined } as Partial<typeof config>))(msg)).toEqual({ status: "logged" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("uploads the PDF, then sends the template with it", async () => {
    const fetch = vi.fn(async (url: string) => (url.endsWith("/media") ? json({ id: "media-1" }) : json({ messages: [{ id: "wamid.1" }] })));
    vi.stubGlobal("fetch", fetch);
    expect(await (await load({}))(msg)).toEqual({ status: "sent", id: "wamid.1" });
    expect(fetch.mock.calls[0][0]).toBe("https://graph.facebook.com/v26.0/1065/media");
    const [url, init] = fetch.mock.calls[1] as unknown as [string, RequestInit];
    expect(url).toBe("https://graph.facebook.com/v26.0/1065/messages");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer EAAG-token");
    const sent = JSON.parse(String(init.body));
    expect(sent.template.components[0].parameters[0].document.id).toBe("media-1");
    expect(sent.template.components[2].parameters[0].text).toBe("tok_abc");
  });

  it("records Meta's error message when sending fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ error: { message: "Template name does not exist in the translation", code: 132001 } }, 404)));
    const r = await (await load({}))(msg);
    expect(r).toEqual({ status: "failed", error: "Meta: Template name does not exist in the translation (code 132001)" });
  });

  it("fails without the PDF (the template's header needs it)", async () => {
    vi.stubGlobal("fetch", vi.fn());
    const r = await (await load({}))({ ...msg, pdf: undefined });
    expect(r.status).toBe("failed");
  });
});
