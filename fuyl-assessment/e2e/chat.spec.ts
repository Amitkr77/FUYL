import { expect, test, type Page } from "@playwright/test";
import { E2E } from "./constants";
import { browserFetch, readMail, runAssessment, trackView } from "./helpers";

/**
 * Assisted assessment: the same one-question-per-screen cards as the standard
 * assessment, plus answering in your own words. The e2e environment points the
 * app at a fake Groq API, so the AI path runs without network or cost.
 */

const aiCalls = async (page: Page) => ((await (await page.request.get(`http://127.0.0.1:${E2E.storePort}/__ai`)).json()) as { calls: number }).calls;

/** Assisted: email first (no checkbox — consent text sits under the button), then the question cards. */
async function startAssisted(page: Page, email: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Assisted assessment" }).click();
  await page.waitForURL("**/chat");
  await page.getByLabel("Your email").fill(email);
  await page.getByRole("button", { name: "Start my assessment" }).click();
  await page.waitForURL("**/q**");
  await expect(page.getByRole("heading", { name: "Let's get started. What should we call you?" })).toBeVisible();
}

/** Type into the card's main input (name/age) and continue — once that card is on screen. */
async function typeAnswer(page: Page, text: string, heading: string | RegExp) {
  await expect(page.getByRole("heading", { name: heading })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).waitFor();
  await page.locator("main form input:not([inert] *)").first().fill(text);
  await page.getByRole("button", { name: "Continue" }).click();
}

const NAME_Q = "Let's get started. What should we call you?";
const AGE_Q = "How old are you?";

/** Answer a choice question in own words. */
async function ownWords(page: Page, text: string) {
  await page.getByLabel("Answer in your own words").fill(text);
  await page.getByRole("button", { name: "Send answer" }).click();
}

test("the welcome screen offers both assessments; assisted asks for the email first", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Start the assessment" })).toBeVisible();
  await page.getByRole("button", { name: "Assisted assessment" }).click();
  await page.waitForURL("**/chat");
  await expect(page.getByRole("heading", { name: "Assisted assessment" })).toBeVisible();
  await expect(page.getByText(/^By starting, you agree to FUYL/)).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(0);

  await page.getByRole("button", { name: "Start my assessment" }).click();
  await expect(page.getByText("Please enter a valid email address.")).toBeVisible();
  await page.getByLabel("Your email").fill("riya@gmial.com");
  await page.getByRole("button", { name: "Start my assessment" }).click();
  await expect(page.getByText("Did you mean")).toBeVisible();
  await page.getByRole("button", { name: "riya@gmail.com" }).click();
  // Same question card as the standard assessment.
  await page.waitForURL("**/q**");
  await expect(page.getByRole("heading", { name: "Let's get started. What should we call you?" })).toBeVisible();
});

test("own words + taps, understood by AI, through to the report and email", async ({ page }) => {
  test.setTimeout(180_000);
  const email = "assisted.riya@example.com";
  const tracker = trackView(page);
  const before = await aiCalls(page);
  await startAssisted(page, email);

  await typeAnswer(page, "hi, my name is riya", NAME_Q);
  await expect(page.getByRole("heading", { name: "Nice to meet you, Riya. Which best describes you?" })).toBeVisible();
  await expect(page.getByText("Noted: Riya")).toBeVisible();

  // Sex and age share a card: tap an option, and the age can be typed in words.
  await page.getByRole("radio", { name: "Female", exact: true }).click();
  await typeAnswer(page, "I'm thirty one", AGE_Q);

  // Location: long lists are dropdowns; the state is asked only for India.
  // Country and state share one card; the state appears once India is picked.
  await expect(page.getByRole("heading", { name: "Where do you live?" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Which state or union territory?" })).toHaveCount(0);
  await page.locator("main select:not([inert] *)").first().selectOption({ label: "India" });
  await expect(page.getByRole("heading", { name: "Which state or union territory?" })).toBeVisible();
  await page.locator("main select:not([inert] *)").nth(1).selectOption({ label: "Delhi" });
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: /pregnant/ })).toBeVisible();

  await ownWords(page, "none of these");
  // Height and weight (for BMI) share a card; units are understood ("5 ft 3" → 160 cm).
  await expect(page.getByRole("heading", { name: "How tall are you?" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "And your weight?" })).toBeVisible();
  await page.locator("main form input:not([inert] *)").first().fill("5 ft 3");
  await page.locator("main form input:not([inert] *)").nth(1).fill("58");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText(/top priorities/)).toBeVisible();
  // No selection limit: pick five.
  await ownWords(page, "energy, sleep, gut, stress and immunity");
  await expect(page.getByText("Noted: Energy, Gut health, Immunity, Stress, Sleep")).toBeVisible();
  await expect(page.getByRole("heading", { name: "How do you usually eat?" })).toBeVisible();
  await expect.poll(() => { const v = tracker.get(); return v?.kind === "question" ? v.question.key : null; }).toBe("diet");
  expect(await aiCalls(page)).toBeGreaterThan(before);

  await runAssessment(page, tracker, { diet: "Vegetarian" });
  await expect(page).toHaveURL(/\/summary/);
  // Email was given up front: no form, just the button.
  await expect(page.getByText(/send a copy to as\*\*\*@example\.com/)).toBeVisible();
  await page.getByRole("button", { name: "See my report" }).click();
  await page.waitForURL("**/result/**", { timeout: 30_000 });

  // Report: summary of findings first, every priority shown, India vs global table.
  // Summary: headline, numbers at a glance, focus-area cards and "Where FUYL fits".
  await expect(page.getByText(/^Riya, your top focus areas are/)).toBeVisible();
  await expect(page.getByRole("list", { name: "Your results at a glance" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Where FUYL fits" })).toBeVisible();
  await expect(page.getByText("FUYL is a dietary supplement, not a replacement for a varied diet.")).toBeVisible();
  await expect(page.getByRole("link", { name: /Explore FUYL/ })).toHaveAttribute("href", /^\/go\//);
  for (const area of ["Energy", "Sleep", "Gut Health", "Stress", "Immunity"]) {
    await expect(page.getByRole("heading", { name: area, exact: true }).first()).toBeVisible();
  }
  // The report opens on the summary; the charts are in the detailed view.
  await expect(page.getByText("Want the full picture?")).toBeVisible();
  await expect(page.getByRole("heading", { name: "How one serve compares with your daily needs" })).toHaveCount(0);
  await page.getByRole("link", { name: "View detailed report" }).first().click();
  await page.waitForURL(/view=detailed/);
  await expect(page.getByRole("link", { name: "Back to summary" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "How one serve compares with your daily needs" })).toBeVisible();
  // Simple first (India only); the global comparison is opt-in, then starts on the person's own sex.
  await expect(page.getByRole("radio", { name: "Women" })).toHaveCount(0);
  await page.getByRole("switch", { name: "Compare with global guidelines" }).click();
  await expect(page.getByRole("radio", { name: "Women" })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("radio", { name: "Both" }).click();
  await expect(page.getByText("India vs global — where they differ")).toBeVisible();
  await expect(page.getByText(/India recommends more: .*Iron \(19 vs 8 mg\)/)).toBeVisible();
  // Visual summary: headline numbers, the profile radar and the formula breakdown.
  await expect(page.getByText("COMPLETE+ ingredients matched to you")).toBeVisible();
  await expect(page.getByRole("img", { name: /^Wellness profile radar/ })).toBeVisible();
  // Overall wellness score (0–100) and the diet gap: meals + one serve vs the daily need.
  await expect(page.getByRole("img", { name: /^Wellness score \d+ out of 100/ })).toBeVisible();
  // BMI from 160 cm / 58 kg = 22.7, healthy for Indian adults.
  await expect(page.getByRole("img", { name: /^BMI 22\.7: Healthy range/ })).toBeVisible();
  await page.getByRole("switch", { name: "Compare with global guidelines" }).click(); // back to the simple view
  await expect(page.getByText("Your meals (estimated)")).toBeVisible();
  await expect(page.getByRole("img", { name: /^Iron: your meals give about \d+%/ })).toBeVisible();
  // Over 100% is explained against safe upper limits, and each nutrient lists foods that match the diet (vegetarian: no meat or eggs).
  await expect(page.getByText("Going over 100% is safe at one serve a day")).toBeVisible();
  await expect(page.getByText(/Found in: amla, guava/)).toBeVisible();
  await expect(page.getByText(/mutton, chicken and fish/)).toHaveCount(0);
  // The blend breakdown is folded away under "Safety & next steps" (information first, no hard sell).
  await page.getByText("What’s in one serve, blend by blend").click();
  await expect(page.getByRole("heading", { name: "Your COMPLETE+, blend by blend" })).toBeVisible();
  // Chapters in the sidebar, a real PDF, and icon-only contact buttons.
  await expect(page.getByRole("navigation", { name: "Chapters" }).first()).toBeVisible();
  const pdf = await page.request.get(new URL(page.url()).pathname + "/pdf");
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect(pdf.headers()["content-disposition"]).toMatch(/FUYL-report-Riya\.pdf/);
  expect((await pdf.body()).subarray(0, 4).toString()).toBe("%PDF");
  for (const label of [/Chat on WhatsApp/, /^Email /, /^Call /]) await expect(page.getByRole("link", { name: label })).toBeVisible();
  // No sticky "buy" bar any more; the product appears once, at the end.
  await expect(page.getByRole("link", { name: /View COMPLETE\+ on fuyl\.in/ })).toHaveCount(1);

  await expect.poll(async () => (await readMail(page, email)).length, { timeout: 15_000 }).toBeGreaterThan(0);
  const mail = (await readMail(page, email))[0].raw;
  expect(mail).toMatch(/SUMMARY OF YOUR FINDINGS|Summary of your findings/);
});

test("an unclear typed answer gets a gentle follow-up and the question stays", async ({ page }) => {
  await startAssisted(page, "assisted.unclear@example.com");
  await typeAnswer(page, "Meera", NAME_Q);
  // Sex + age share a tap card; the own-words box is on single questions such as pregnancy.
  await page.getByRole("radio", { name: "Female", exact: true }).click();
  await typeAnswer(page, "32", AGE_Q);
  await page.locator("main select:not([inert] *)").first().selectOption({ label: "India" });
  await page.locator("main select:not([inert] *)").nth(1).selectOption({ label: "Delhi" });
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: /pregnant/ })).toBeVisible();
  await ownWords(page, "blue");
  await expect(page.getByText("Hmm, could you say that another way?")).toBeVisible();
  await expect(page.getByRole("heading", { name: /pregnant/ })).toBeVisible();
});

test("urgent symptoms get a doctor/helpline reply and the question waits", async ({ page }) => {
  await startAssisted(page, "assisted.urgent@example.com");
  await typeAnswer(page, "I have chest pain right now", NAME_Q);
  await expect(page.getByText(/call 112/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Let's get started. What should we call you?" })).toBeVisible();
});

test("if the AI is down, typed answers are still understood (built-in fallback)", async ({ page }) => {
  await startAssisted(page, "assisted.fallback@example.com");
  await typeAnswer(page, "Asha", NAME_Q);
  await page.getByRole("radio", { name: "Female", exact: true }).click();
  await typeAnswer(page, "34", AGE_Q);
  await page.locator("main select:not([inert] *)").first().selectOption({ label: "India" });
  await page.locator("main select:not([inert] *)").nth(1).selectOption({ label: "Delhi" });
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: /pregnant/ })).toBeVisible();
  await ownWords(page, "__ai_down none of these");
  await expect(page.getByRole("heading", { name: "How tall are you?" })).toBeVisible();
  await expect(page.getByText("Noted: None of these")).toBeVisible();
});

test("under 19 stops, with the usual way back to correct the age", async ({ page }) => {
  await startAssisted(page, "assisted.teen@example.com");
  await typeAnswer(page, "Ananya", NAME_Q);
  await page.getByRole("radio", { name: "Female", exact: true }).click();
  await typeAnswer(page, "seventeen", AGE_Q);
  await expect(page.getByText("Made a mistake? Use the back arrow above to change your answer.")).toBeVisible();
});

test("the assist API rejects junk, other questions, and standard sessions", async ({ page }) => {
  await startAssisted(page, "assisted.api@example.com");
  const tooLong = await browserFetch(page, "/api/assist", { method: "POST", body: { key: "name", text: "x".repeat(600) } });
  expect(tooLong.status).toBe(400);
  const wrongKey = await browserFetch(page, "/api/assist", { method: "POST", body: { key: "conditions", text: "none" } });
  expect(wrongKey.status).toBe(409);
  const finishEarly = await browserFetch(page, "/api/chat/finish", { method: "POST" });
  expect(finishEarly.status).toBe(409);

  // A standard session can't use typed answers.
  await page.goto("/");
  await page.getByRole("button", { name: "Start the assessment" }).click();
  await page.waitForURL("**/q");
  const std = await browserFetch(page, "/api/assist", { method: "POST", body: { key: "name", text: "Riya" } });
  expect(std.status).toBe(403);
});

/** Quoted-printable soft line breaks would split the link; join them back. */
const decodeQp = (raw: string) => raw.replace(/=\r?\n/g, "").replace(/=3D/g, "=");

test("leaving midway: answers are saved, one email links back to the exact question on any device", async ({ page, browser }) => {
  const email = "assisted.resume@example.com";
  await startAssisted(page, email);
  await typeAnswer(page, "Leela", NAME_Q);
  await page.getByRole("radio", { name: "Female", exact: true }).click();
  await expect(page.getByRole("heading", { name: AGE_Q })).toBeVisible();

  // The user leaves. The scheduled job finds the quiet assessment and emails a continue link.
  const cron = () => page.request.get(`${E2E.baseURL}/api/cron/reminders`, { headers: { authorization: `Bearer ${E2E.cronSecret}` } });
  const first = await cron();
  expect(first.status()).toBe(200);
  expect(await first.json()).toMatchObject({ ok: true });
  let raw = "";
  await expect
    .poll(async () => {
      raw = (await readMail(page, email)).find((m) => /answers are saved/.test(decodeQp(m.raw)))?.raw ?? "";
      return raw;
    })
    .not.toBe("");
  const body = decodeQp(raw);
  expect(body).toMatch(/Hi Leela, your answers are saved/);
  // No health answers in the email — just progress and the link.
  expect(body).not.toMatch(/Female/);
  const token = body.match(/\/resume\/([A-Za-z0-9_-]{16,64})/)?.[1];
  expect(token).toBeTruthy();

  // Only one reminder, however often the job runs.
  await cron();
  expect((await readMail(page, email)).filter((m) => /answers are saved/.test(decodeQp(m.raw)))).toHaveLength(1);

  // A different device: the link opens the saved assessment at the exact question.
  const other = await browser.newContext();
  const p2 = await other.newPage();
  await p2.goto(`/resume/${token}`);
  await expect(p2).toHaveURL(/\/q/);
  await expect(p2.getByRole("heading", { name: AGE_Q })).toBeVisible();
  // The welcome screen there now says "Welcome back".
  await p2.goto("/");
  await expect(p2.getByText("Welcome back! Your answers are saved.")).toBeVisible();
  await p2.getByRole("button", { name: /^Continue/ }).click();
  await expect(p2.getByRole("heading", { name: AGE_Q })).toBeVisible();
  await other.close();

  // A broken or unknown link explains itself instead of failing.
  await page.goto("/resume/not-a-real-token-1234567890");
  await expect(page).toHaveURL(/resume=expired/);
});

test("the cron endpoint needs the secret", async ({ request }) => {
  expect((await request.get("/api/cron/reminders")).status()).toBe(401);
});
