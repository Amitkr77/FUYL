import { expect, test } from "@playwright/test";
import { browserFetch, openReview, runAssessment, startAssessment, trackView, unlock } from "./helpers";

/** Flow behaviour: consent, resume, edit-from-summary, email gate, links. */

test("no consent checkbox: the consent wording sits under the Start button, and starting records consent", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText(/^By starting, you agree to FUYL using your answers/)).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await page.getByRole("button", { name: "Start the assessment" }).click();
  await page.waitForURL("**/q");
  // Progress is shown as four named stages and time left, not a question count.
  const progress = page.getByRole("progressbar", { name: "Assessment progress" });
  await expect(progress).toContainText("Stage 1 of 4: About you");
  for (const stage of ["About you", "Your priorities", "Health score", "Safety"]) await expect(progress).toContainText(stage);
  await expect(page.getByText(/min left|under a minute left/i)).toBeVisible();
});

test("a refresh mid-way resumes at the same question", async ({ page }) => {
  const tracker = trackView(page);
  await startAssessment(page);
  await page.locator("main form input:not([inert] *)").fill("Meera");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Nice to meet you, Meera. Which best describes you?" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Nice to meet you, Meera. Which best describes you?" })).toBeVisible();
  expect(tracker.get()?.kind).toBe("question");
});

test("Back re-shows the previous answer; option tiles are keyboard accessible", async ({ page }) => {
  await startAssessment(page);
  await page.locator("main form input:not([inert] *)").fill("Kabir");
  await page.getByRole("button", { name: "Continue" }).click();
  // Sex and age share a card: pick with the keyboard, type the age, continue.
  const male = page.getByRole("radio", { name: "Male", exact: true });
  await male.focus();
  await page.keyboard.press("Enter");
  await expect(male).toHaveAttribute("aria-checked", "true");
  await page.getByRole("radio", { name: "Yes", exact: true }).click();
  await page.locator("main form input:not([inert] *)").fill("30");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "How tall are you?" })).toBeVisible();
  // Back re-opens the whole card with its answers.
  await page.getByRole("button", { name: "Previous question" }).click();
  await expect(page.getByRole("radio", { name: "Male", exact: true })).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("main form input:not([inert] *)")).toHaveValue("30");
});

test("editing an answer from the summary opens the new branch and updates the summary", async ({ page }) => {
  const tracker = trackView(page);
  await startAssessment(page);
  await runAssessment(page, tracker, { sex: "Male", priorities: ["Energy"], diet: "Vegetarian" });
  // The email step comes first; reviewing answers is optional and folded away.
  await expect(page.getByRole("heading", { name: /Your report is ready/ })).toBeVisible();
  await openReview(page);
  await expect(page.getByText("Your priorities are energy.")).toBeVisible();
  await expect(page.getByText(/sleeping/i)).toHaveCount(0);

  // Switch the focus area to sleep: its questions are a new branch, asked next.
  tracker.reset();
  await page.getByRole("link", { name: /Your priorities are energy\./ }).click();
  await page.waitForURL(/\/q\?edit=priorities/);
  await page.getByRole("checkbox", { name: "Energy", exact: true }).click();
  await page.getByRole("checkbox", { name: "Sleep", exact: true }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  // The edit opened a new branch: the summary sends us straight on to its first question
  // (rendered on the server, so re-read the session for the tracker).
  await expect(page.getByRole("heading", { level: 1, name: "What's the main problem with your sleep?" })).toBeVisible();
  tracker.reset();
  await browserFetch(page, "/api/session");
  const { asked } = await runAssessment(page, tracker, {});
  // Sleep's concern question and its follow-up are the new branch; the health score (asked first) isn't asked again.
  expect(asked).toEqual(expect.arrayContaining(["concern_sleep", "detail_sleep_onset"]));
  expect(asked).not.toContain("sleep_hours");
  expect(asked).not.toContain("concern_energy");

  await page.waitForURL("**/summary");
  await openReview(page);
  await expect(page.getByText("Your priorities are better sleep.")).toBeVisible();
  // Answers that don't depend on the priorities are kept as they were.
  await expect(page.getByText(/^You follow a vegetarian/i)).toBeVisible();
});

test("email gate validates, and unlocking is idempotent", async ({ page }) => {
  const tracker = trackView(page);
  await startAssessment(page);
  await runAssessment(page, tracker, { sex: "Male" });
  await page.getByLabel("Email address").fill("not-an-email");
  await page.getByRole("button", { name: "See my report" }).click();
  await expect(page.getByText("Please enter a valid email address.")).toBeVisible();

  await unlock(page, "idem.e2e@example.com");
  const first = page.url();
  // Visiting the summary again goes straight back to the same report.
  await page.goto("/summary");
  await expect(page).toHaveURL(first);
});

test("unknown report links show a friendly 404", async ({ page }) => {
  const res = await page.goto("/result/this-token-does-not-exist-123");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: /We couldn’t find that/ })).toBeVisible();
});

test("answers can't be submitted for questions that aren't on screen", async ({ page }) => {
  await startAssessment(page);
  const res = await browserFetch(page, "/api/answer", { method: "POST", body: { key: "medications", input: { values: ["none"] } } });
  expect(res.status).toBe(409);
  const bad = await browserFetch(page, "/api/answer", { method: "POST", body: { key: "name", input: { text: "<script>" } } });
  expect(bad.status).toBe(422);
});

test.describe("mobile", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("full assessment on a phone", async ({ page }) => {
    const tracker = trackView(page);
    await startAssessment(page);
    const { end } = await runAssessment(page, tracker, { sex: "Female", pregnancy: "None of these" });
    expect(end).toBe("summary");
    await unlock(page, "mobile.e2e@example.com");
    await expect(page.getByRole("heading", { name: "Made for Sam" })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
});

test("the browser Back button returns to the previous question, and Forward goes ahead again", async ({ page }) => {
  await startAssessment(page);
  await page.locator("main form input:not([inert] *)").fill("Tara");
  await page.getByRole("button", { name: "Continue" }).click();
  // Sex + age share a card.
  await page.getByRole("radio", { name: "Female", exact: true }).click();
  await page.getByRole("radio", { name: "Yes", exact: true }).click();
  await page.locator("main form input:not([inert] *)").fill("29");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: /pregnant/ })).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(/\/q\?q=sex$/);
  await expect(page.getByRole("radio", { name: "Female", exact: true })).toHaveAttribute("aria-checked", "true");

  await page.goForward();
  await expect(page.getByRole("heading", { name: /pregnant/ })).toBeVisible();
});

test("an email typo gets a 'Did you mean…?' prompt before the report is sent", async ({ page }) => {
  const tracker = trackView(page);
  await startAssessment(page);
  await runAssessment(page, tracker, { sex: "Male" });
  await page.getByLabel("Email address").fill("typo.e2e@gmial.com");
  await page.getByRole("button", { name: "See my report" }).click();
  await expect(page.getByText("Did you mean")).toBeVisible();
  await page.getByRole("button", { name: "Yes, use typo.e2e@gmail.com" }).click();
  await page.waitForURL("**/result/**", { timeout: 20_000 });
  await expect(page.getByText(/sent to ty\*\*\*@gmail\.com/)).toBeVisible();
});

test("Retake starts a fresh assessment; the old report keeps working", async ({ page }) => {
  const tracker = trackView(page);
  await startAssessment(page);
  await runAssessment(page, tracker, { sex: "Male" });
  await unlock(page, "retake.e2e@example.com");
  const reportUrl = page.url();

  await page.getByRole("button", { name: "Retake" }).click();
  await page.waitForURL((u) => new URL(u).pathname === "/");
  // No "Welcome back" for the finished assessment, and starting goes to the first question.
  await expect(page.getByText("Welcome back! Your answers are saved.")).toHaveCount(0);
  await page.getByRole("button", { name: "Start the assessment" }).click();
  await page.waitForURL("**/q");
  await expect(page.getByRole("heading", { name: "Let's get started. What should we call you?" })).toBeVisible();

  // The earlier report is still there at its own link.
  await page.goto(reportUrl);
  await expect(page.getByRole("heading", { name: /Made for/ })).toBeVisible();
});
