import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { DEFAULT_TEMPLATES } = await import("./template-defaults");

const whatsapp = DEFAULT_TEMPLATES.filter((t) => t.channel === "whatsapp" && t.id !== "otp.whatsapp");

/** Rules Meta applies when it reviews a template; docs/whatsapp-templates.md mirrors these texts. */
describe("WhatsApp templates follow Meta's rules", () => {
  it.each(whatsapp.map((t) => [t.id, t] as const))("%s", (_id, t) => {
    const body = t.body.trim();
    expect(body.startsWith("{{")).toBe(false);
    expect(body.endsWith("}}")).toBe(false);
    expect(body).not.toMatch(/\}\}\s*\{\{/); // no two variables side by side
    expect(body.length).toBeLessThanOrEqual(1024);
    expect(t.providerName).toMatch(/^[a-z0-9_]+$/);
    // Variables appear in the text in the same order the app sends them.
    const order = [...new Set([...body.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]))];
    expect(order).toEqual(t.params);
  });
});
