import { expect, test, type Page } from "@playwright/test";
import { browserFetch, readMail } from "./helpers";
import { E2E } from "./constants";

/**
 * The standard assessment (Frozen Spec v1): one-tap screens → contact step →
 * report link (score at once, words after) → PDF, share card, shop link,
 * unsubscribe, delete my data, and the 2-reports-in-30-days limit.
 */

const tap = async (page: Page, label: string) => {
  await page.getByRole("radio", { name: label, exact: true }).first().click();
};
const tick = (page: Page, label: string) => page.getByRole("checkbox", { name: label, exact: true }).first().click();
const cont = (page: Page) => page.getByRole("button", { name: /Continue/ }).click();
const heading = (page: Page, text: string | RegExp) => expect(page.getByRole("heading", { level: 1, name: text })).toBeVisible();

/** Answers every screen (25–34 woman, vegetarian, Gut + Stress) and stops at the contact step. */
async function answerQuiz(page: Page, query = "") {
  await page.goto(`/assessment${query}`);
  await heading(page, "How old are you?");
  await tap(page, "25–34");
  await heading(page, "What is your gender?");
  await tap(page, "Female");
  await heading(page, "Your height and weight");
  await page.getByLabel("Height (cm)").fill("160");
  await page.getByLabel("Weight (kg)").fill("62");
  await cont(page);
  await heading(page, "Which best describes your diet?");
  await tap(page, "Vegetarian");
  await heading(page, /medication/);
  await tick(page, "None");
  await cont(page);
  await heading(page, /pregnant/);
  await tap(page, "No");
  await heading(page, "What would you like to improve?");
  await tick(page, "Gut health");
  await tick(page, "Stress");
  await cont(page);
  // Follow-ups (R12: the Stress follow-up also asks ST1 and ST2).
  for (let i = 0; i < 2; i++) {
    await heading(page, "Which of these affect you most?");
    const boxes = page.getByRole("checkbox");
    await boxes.nth(0).click();
    await boxes.nth(1).click();
    const groups = page.getByRole("radiogroup");
    for (let g = 0; g < (await groups.count()); g++) await groups.nth(g).getByRole("radio").nth(1).click();
    await cont(page);
  }
  // Pillar screens until the supplements question.
  for (let k = 0; k < 10; k++) {
    const h = page.getByRole("heading", { level: 1 }).first();
    await expect(h).toBeVisible();
    if ((await h.textContent())?.includes("supplements")) break;
    const before = await h.textContent();
    const groups = page.getByRole("radiogroup");
    for (let g = 0; g < (await groups.count()); g++) await groups.nth(g).getByRole("radio").nth(1).click();
    await expect(page.getByRole("heading", { level: 1 }).first()).not.toHaveText(before ?? "");
  }
  await tick(page, "Multivitamin");
  await cont(page);
  await heading(page, "Your report is ready. Where should we send it?");
}

async function submitContact(page: Page, contact: { name: string; phone: string; email: string }, marketing = false) {
  await page.getByLabel("Your name").fill(contact.name);
  await page.getByLabel("WhatsApp number").fill(contact.phone);
  await page.getByRole("textbox", { name: "Email" }).fill(contact.email);
  // The report box starts ticked.
  await expect(page.getByRole("checkbox", { name: /Create my report and send it/ })).toBeChecked();
  if (marketing) await page.getByText("Send me health tips and offers").click();
  await page.getByRole("button", { name: /See my report/ }).click();
}

test("full standard assessment on a phone → report, PDF, share card, shop link and email", async ({ browser }) => {
  test.slow(); // the whole quiz, the contact checks, then the report, PDF, card, shop link and email
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const email = "std.full@example.com";
  await answerQuiz(page, "?utm_source=e2e&utm_campaign=stdfull");

  // The report box starts ticked and is marked required; unticking it makes the button inactive and a tap explains why.
  await expect(page.getByText("+91", { exact: true })).toBeVisible();
  await expect(page.getByText("(required)")).toBeVisible();
  await expect(page.getByText("(optional)")).toBeVisible();
  await page.getByLabel("Your name").fill("Meera Iyer");
  await page.getByLabel("WhatsApp number").fill("98765");
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByRole("button", { name: /See my report/ }).click();
  await expect(page.getByText("Please enter a valid 10-digit mobile number.")).toBeVisible();
  await page.getByLabel("WhatsApp number").fill("98765 00001");
  await page.getByText("Create my report and send it").click();
  await expect(page.getByRole("button", { name: /See my report/ })).toHaveAttribute("aria-disabled", "true");
  // Playwright won't click an aria-disabled button on its own; a person's tap still reaches it.
  await page.getByRole("button", { name: /See my report/ }).click({ force: true });
  await expect(page.getByText("Please tick the first box to get your report.")).toBeVisible();
  await page.getByText("Create my report and send it").click();
  await page.getByRole("button", { name: /See my report/ }).click();

  await page.waitForURL(/\/report\/[A-Za-z0-9_-]{40,}$/);
  const token = page.url().split("/report/")[1];
  // Score first (code), then the full report.
  await expect(page.getByText("out of 100").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Popular supplements" })).toBeVisible({ timeout: 90_000 });
  await expect(page.getByRole("heading", { name: "Six pillars, one score" })).toBeVisible();
  // The closing box: buy and free consultation (the desktop banner's shop button is hidden on a phone).
  await expect(page.getByText("Get FUYL Complete+ · 10% off").filter({ visible: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Buy FUYL Complete+ · 10% off" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Book a Free Consultation" })).toHaveAttribute("href", `/report/${token}/consult?m=report`);

  const pdf = await page.request.get(`/report/${token}/pdf`);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  const card = await page.request.get(`/report/${token}/card`);
  expect(card.status()).toBe(200);
  expect(card.headers()["content-type"]).toBe("image/png");
  const shop = await page.request.get(`/report/${token}/shop?m=report`, { maxRedirects: 0 });
  expect(shop.status()).toBe(302);
  const to = decodeURIComponent(shop.headers().location ?? "");
  expect(to).toContain("FUYLASSESSMENT10");
  expect(to).toContain("utm_source=assessment");
  expect(to).toContain("utm_campaign=stdfull");
  const consult = await page.request.get(`/report/${token}/consult?m=pdf`, { maxRedirects: 0 });
  expect(consult.status()).toBe(302);
  // With linking on, the booking link carries a hand-off reference (never the report's own token).
  expect(consult.headers().location).toMatch(/^https:\/\/fuyl-experts\.fuyl\.in\/book\?utm_source=assessment&utm_medium=pdf&ar=[A-Za-z0-9_-]{32,}$/);
  expect(consult.headers().location).not.toContain(token);

  // Email with the PDF attached and an unsubscribe link.
  await expect.poll(async () => (await readMail(page, email)).filter((m) => /Your FUYL Wellness Report/.test(m.raw)).length, { timeout: 30_000 }).toBeGreaterThan(0);
  const mail = (await readMail(page, email)).find((m) => /Your FUYL Wellness Report/.test(m.raw))!;
  expect(mail.raw).toContain("application/pdf");
  expect(mail.raw).toMatch(/List-Unsubscribe/i);
  await ctx.close();
});

test("under 18 → the quiz ends politely; changing the age continues", async ({ page }) => {
  await page.goto("/assessment");
  await tap(page, "Under 18");
  await expect(page.getByRole("heading", { name: "Thank you for your interest" })).toBeVisible();
  await page.getByRole("button", { name: "Change my age" }).click();
  await heading(page, "How old are you?");
  await tap(page, "35–44");
  await heading(page, "What is your gender?");
});

test("answers survive a reload (kept in the browser only)", async ({ page }) => {
  await page.goto("/assessment");
  await tap(page, "45–54");
  await heading(page, "What is your gender?");
  await page.reload();
  await heading(page, "What is your gender?");
  await expect(page.getByText("Welcome back, your answers are saved.")).toBeVisible();
});

test("company link shows the employer note", async ({ page }) => {
  await page.goto("/assessment?c=E2ECO");
  await expect(page.getByText("Your employer sees only group totals")).toBeVisible();
});

test("third report in 30 days → latest report again with the limit message", async ({ page }) => {
  const contact = { name: "Ravi K", phone: "9876500002", email: "std.limit@example.com" };
  for (let i = 0; i < 2; i++) {
    await answerQuiz(page);
    await submitContact(page, contact);
    await page.waitForURL(/\/report\//);
  }
  await answerQuiz(page);
  await submitContact(page, contact);
  await expect(page.getByRole("heading", { name: "You already have a recent report" })).toBeVisible();
  await page.getByRole("button", { name: /See my latest report/ }).click();
  await page.waitForURL(/\/report\//);
});

test("Book a Free Consultation shares the report with the expert portal, only with the shared secret", async ({ page }) => {
  test.slow(); // a whole quiz, then every partner call, then delete-my-data
  await answerQuiz(page);
  await submitContact(page, { name: "Kavya Rao", phone: "9876500011", email: "std.partner@example.com" });
  await page.waitForURL(/\/report\/[A-Za-z0-9_-]{40,}$/);
  const token = page.url().split("/report/")[1];
  const auth = { Authorization: `Bearer ${E2E.partnerSecret}` };

  // The button's redirect carries a hand-off reference once the report is ready.
  let ref = "";
  await expect
    .poll(
      async () => {
        const r = await page.request.get(`/report/${token}/consult?m=report`, { maxRedirects: 0 });
        ref = new URL(r.headers().location).searchParams.get("ar") ?? "";
        return ref;
      },
      { timeout: 60_000 },
    )
    .toMatch(/^[A-Za-z0-9_-]{32,}$/);

  // Only the portal, with the shared secret, can read it.
  expect((await page.request.get(`/api/partner/handoff?ref=${ref}`)).status()).toBe(401);
  expect((await page.request.get(`/api/partner/handoff?ref=${ref}`, { headers: { Authorization: "Bearer not-the-secret" } })).status()).toBe(401);
  const handoff = await page.request.get(`/api/partner/handoff?ref=${ref}`, { headers: auth });
  expect(handoff.status()).toBe(200);
  expect(await handoff.json()).toMatchObject({ ok: true, name: "Kavya Rao", email: "std.partner@example.com", phone: "9876500011", wellness: expect.any(Number) });

  // Nothing is shared until the booking is attached.
  expect((await page.request.get("/api/partner/summary?booking=req_e2e_1", { headers: auth })).status()).toBe(404);
  const slotStart = new Date(Date.now() + 2 * 86_400_000).toISOString();
  const share = await page.request.post("/api/partner/share", { headers: auth, data: { ref, bookingId: "req_e2e_1", slotStart } });
  expect(share.status()).toBe(200);
  // A used hand-off no longer prefills, and can't move to another booking.
  expect((await page.request.get(`/api/partner/handoff?ref=${ref}`, { headers: auth })).status()).toBe(404);
  expect((await page.request.post("/api/partner/share", { headers: auth, data: { ref, bookingId: "req_e2e_2", slotStart } })).status()).toBe(409);

  const summary = await page.request.get("/api/partner/summary?booking=req_e2e_1", { headers: auth });
  expect(summary.status()).toBe(200);
  const s = (await summary.json()).summary;
  expect(s).toMatchObject({ firstName: "Kavya", wellness: expect.any(Number), safety: { conditions: expect.any(Array) } });
  expect(s.pillars.length).toBeGreaterThan(0);
  expect(s.focus.length).toBeGreaterThan(0);

  // The full report: a signed link that works on its own; a changed signature doesn't.
  const link = await page.request.post("/api/partner/report-link", { headers: auth, data: { bookingId: "req_e2e_1", viewer: "expert e2e (E2E Expert)" } });
  expect(link.status()).toBe(200);
  const { url } = await link.json();
  expect(url).not.toContain(token);
  const pdf = await page.request.get(url);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  const tampered = new URL(url);
  tampered.searchParams.set("s", "A".repeat(43));
  expect((await page.request.get(tampered.toString())).status()).toBe(403);

  // The phone match finds this report by its number (and nothing for another number).
  const match = await page.request.post("/api/partner/match", { headers: auth, data: { phone: "+919876500011" } });
  expect(match.status()).toBe(200);
  expect(await match.json()).toMatchObject({ ok: true, ref: expect.stringMatching(/^[A-Za-z0-9_-]{32,}$/), wellness: s.wellness });
  expect((await page.request.post("/api/partner/match", { headers: auth, data: { phone: "+919000000999" } })).status()).toBe(404);

  // Asking to delete their data withdraws the share at once. (Leave the page first: a hash-only change doesn't reload it.)
  await page.goto("/");
  await page.goto(`/report/${token}#delete`);
  await page.getByRole("button", { name: "Yes, delete my data" }).click({ timeout: 90_000 });
  await expect(page.getByText(/Request received/)).toBeVisible();
  expect((await page.request.get("/api/partner/summary?booking=req_e2e_1", { headers: auth })).status()).toBe(410);
  expect((await page.request.post("/api/partner/match", { headers: auth, data: { phone: "+919876500011" } })).status()).toBe(404);
  expect((await page.request.get(url)).status()).toBe(410);
});

test("unsubscribe and delete-my-data from the report link", async ({ page }) => {
  await answerQuiz(page);
  await submitContact(page, { name: "Asha P", phone: "9876500003", email: "std.delete@example.com" }, true);
  await page.waitForURL(/\/report\//);
  const token = page.url().split("/report/")[1];

  await page.goto(`/report/${token}/unsubscribe`);
  await expect(page.getByRole("heading", { name: "Stop tips and offers?" })).toBeVisible();
  await page.getByRole("button", { name: "Unsubscribe" }).click();
  await expect(page.getByRole("heading", { name: "You're unsubscribed" })).toBeVisible();

  await page.goto(`/report/${token}#delete`);
  await page.getByRole("button", { name: "Yes, delete my data" }).click({ timeout: 90_000 });
  await expect(page.getByText(/Request received/)).toBeVisible();
});

test("the submit API checks answers and consent on the server", async ({ page }) => {
  await page.goto("/assessment");
  const noConsent = await browserFetch(page, "/api/std/submit", {
    method: "POST",
    body: { answers: { P1: "25-34" }, contact: { name: "X", phone: "9876500004", email: "x@example.com" }, consent: { report: false, marketing: false } },
  });
  expect(noConsent.status).toBe(400);
  const incomplete = await browserFetch(page, "/api/std/submit", {
    method: "POST",
    body: { answers: { P1: "25-34" }, contact: { name: "X", phone: "9876500004", email: "x@example.com" }, consent: { report: true, marketing: false } },
  });
  expect(incomplete.status).toBe(400);
  expect(incomplete.text).toContain("Some answers are missing");
  const bad = await page.request.get("/report/not-a-real-token-but-long-enough");
  expect(bad.status()).toBe(404);
});
