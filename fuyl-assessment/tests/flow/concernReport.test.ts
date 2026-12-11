import { createElement } from "react";
import { renderToBuffer } from "@react-pdf/renderer";
import { describe, expect, it } from "vitest";
import { buildResult, type Answers } from "@/engine";
import { concernHeadline } from "@/engine/concernReport";
import { seedKnowledgeBase } from "@/kb";
import { concernsFor } from "@/kb/concerns";
import { ReportPdf } from "@/lib/pdf/ReportPdf";
import { buildReportEmail } from "@/lib/reportEmail";
import { legacyKnowledgeBase } from "../fixtures/legacyKb";

/** The PDF and email follow the summary's four sections for concern-based reports. */
const kb = seedKnowledgeBase();
const gut = concernsFor("gut")[0];
const sleep = concernsFor("sleep")[0];

const answers: Answers = {
  name: { text: "Ri<b>ya" },
  sex: { values: ["female"] },
  age: { number: 31 },
  country: { values: ["in"] },
  pregnancy: { values: ["no"] },
  height: { number: 160 },
  weight: { number: 58 },
  priorities: { values: ["gut", "sleep"] },
  concern_gut: { values: [gut.key] },
  gut_freq: { values: ["weekly"] },
  concern_sleep: { values: [sleep.key] },
  sleep_hours: { values: ["5_6"] },
  diet: { values: ["veg"] },
  fruit_veg: { values: ["2_3"] },
  water: { values: ["1_2"] },
  stress_level_g: { values: ["moderate"] },
  exercise_g: { values: ["1_2"] },
  colds_g: { values: ["0_1"] },
  smoke: { values: ["no"] },
  alcohol: { values: ["never"] },
  health_gate: { values: ["no"] },
  supplements: { values: ["none"] },
  allergies: { values: ["none"] },
};
const result = buildResult(kb, answers);
const input = { result, resultUrl: "https://assess.example/result/abc", productUrl: "https://fuyl.in/products/fuyl-complete", productTitle: "FUYL COMPLETE+", priceFrom: 1499 };

describe("concern-based email", () => {
  it("has the takeaway and all four sections, in order", () => {
    const { html, text } = buildReportEmail(input);
    const order = ["Your overall health score", "Foods &amp; habits that help", "Common supplements", "COMPLETE+ for your priorities"];
    const at = order.map((t) => html.indexOf(t));
    expect(at.every((i) => i > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    for (const t of order) expect(text).toContain(t.replace("&amp;", "&").toUpperCase());
    expect(text).toContain(concernHeadline(result));
    expect(html).toContain(gut.title);
    expect(html).toContain(sleep.title);
    expect(html).toContain("Gut");
    expect(html).toContain("What to do:");
    // Section 4 lists ingredient names only — no doses.
    expect(html.slice(html.indexOf("COMPLETE+ for your priorities"))).not.toMatch(/\d+\s?(mg|mcg)\b/);
    expect(html).toMatch(/strong evidence|moderate evidence|weak evidence/);
    expect(html).toContain(`${result.wellness!.score}`);
  });

  it("escapes what the person typed", () => {
    const { html } = buildReportEmail(input);
    expect(html).not.toContain("Ri<b>ya");
    expect(html).toContain("Ri&lt;b&gt;ya");
  });

  it("leaves out the COMPLETE+ section when the product isn't shown", () => {
    const { html } = buildReportEmail({ ...input, result: { ...result, showProduct: false } });
    expect(html).not.toContain("COMPLETE+ for your priorities");
    expect(html).toContain("Common supplements");
  });
});

describe("PDF", () => {
  const render = (r: typeof result) =>
    renderToBuffer(
      createElement(ReportPdf, {
        result: r,
        createdAt: new Date("2026-12-11T10:00:00Z"),
        productTitle: "FUYL COMPLETE+",
        productUrl: "https://fuyl.in/products/fuyl-complete",
        disclaimer: "Not medical advice.",
        support: { email: "care@example.com", phone: "+91 00000 00000" },
      }) as Parameters<typeof renderToBuffer>[0],
    );

  it("renders the concern-based report", async () => {
    const buf = await render(result);
    expect(buf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(buf.length).toBeGreaterThan(5000);
  }, 30_000);

  it("still renders an older report", async () => {
    const old = buildResult(legacyKnowledgeBase(), { name: { text: "Sam" }, sex: { values: ["male"] }, age: { number: 30 }, priorities: { values: ["energy"] } });
    expect(old.concerns).toBeUndefined();
    const buf = await render(old);
    expect(buf.subarray(0, 5).toString()).toBe("%PDF-");
  }, 30_000);
});
