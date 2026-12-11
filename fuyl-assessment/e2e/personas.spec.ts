import { expect, test } from "@playwright/test";
import { readMail, runAssessment, startAssessment, trackView, unlock } from "./helpers";

/** Concern titles in section 2 (one block per priority area, its concerns as chips). */
const CONCERN_TITLES = '#what-helps ul[aria-label^="Your concerns"] > li > span:first-child';

/**
 * Real people, start to finish, through the UI. Each checks the adaptive path
 * (what was and wasn't asked) and the result that comes out.
 */

test("stressed desk worker on anxiety medicine → stress & sleep lead, consult note, product link works", async ({ page }) => {
  const tracker = trackView(page);
  await startAssessment(page, "?utm_source=e2e&utm_campaign=personas");
  const { asked, end } = await runAssessment(page, tracker, {
    name: "Riya",
    sex: "Female",
    age: "31",
    pregnancy: "None of these",
    priorities: ["Stress", "Sleep"],
    concern_stress: ["Feeling anxious or on edge"],
    stress_level: "High — often stressed",
    concern_sleep: ["Trouble falling asleep"],
    sleep_hours: "5–6 hours",
    diet: "Vegetarian",
    health_gate: "Yes",
    conditions: ["None of these"],
    medications: ["Sleep, anxiety or antidepressant medicine"],
  });
  expect(end).toBe("summary");
  expect(asked).toEqual(expect.arrayContaining(["pregnancy", "concern_stress", "stress_level", "concern_sleep", "sleep_hours", "supplements", "medications"]));
  // Each health-score fact is asked once (in the health score); sleep quality is covered by her sleep priority.
  for (const k of ["stress_level_g", "sleep_hours_g", "sleep_quality"]) expect(asked).not.toContain(k);
  // Only the areas she picked get concern questions.
  expect(asked.filter((k) => k.startsWith("concern_")).sort()).toEqual(["concern_sleep", "concern_stress"]);

  await expect(page.getByRole("heading", { name: /Your report is ready, Riya/ })).toBeVisible();
  // The focus areas are shown plainly before the email step.
  await expect(page.getByRole("list", { name: "Your focus areas" })).toContainText("Stress");
  await unlock(page, "riya.e2e@example.com");

  await expect(page.getByRole("heading", { name: "Made for Riya" })).toBeVisible();

  // The report email went out over SMTP (captured by the test mail server).
  await expect.poll(async () => (await readMail(page, "riya.e2e@example.com")).some((m) => /Subject: Riya, your FUYL wellness report is ready/.test(m.raw))).toBe(true);
  await expect(page.getByRole("heading", { name: "Before you start" })).toBeVisible();
  await expect(page.getByText("Sleep, anxiety or antidepressant medicine", { exact: true })).toBeVisible();
  // The four sections: health score, what helps, supplements people use, COMPLETE+.
  await expect(page.getByRole("heading", { name: "Your overall health score" })).toBeVisible();
  const concerns = await page.locator(CONCERN_TITLES).allInnerTexts();
  expect([...concerns].sort()).toEqual(["Falling asleep", "Feeling anxious or on edge"]);
  await expect(page.getByRole("heading", { name: "Common supplements" })).toBeVisible();
  await expect(page.locator("#supplements").getByText(/Strong evidence|Moderate evidence|Weak evidence/).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "COMPLETE+ for your priorities" })).toBeVisible();

  const cta = page.getByRole("link", { name: /View COMPLETE\+ on fuyl\.in/ });
  const href = await cta.getAttribute("href");
  expect(href).toMatch(/^\/go\/[A-Za-z0-9_-]+$/);
  const go = await page.request.get(href!, { maxRedirects: 0 });
  expect(go.status()).toBe(302);
  const location = new URL(go.headers().location);
  expect(location.pathname).toBe("/products/fuyl-complete");
  expect(location.searchParams.get("utm_source")).toBe("fuyl-assessment");

  // The answers behind a card are one tap away (detailed view).
  await page.getByRole("link", { name: "View detailed report" }).first().click();
  await page.waitForURL(/view=detailed/);
  await page.getByText("Why am I seeing this?").first().click();
  await expect(page.getByText("Everything in this card comes from these answers:").first()).toBeVisible();
});

test("vegan runner → fitness concerns only, activity asked once; no female-only questions", async ({ page }) => {
  const tracker = trackView(page);
  await startAssessment(page);
  const { asked } = await runAssessment(page, tracker, {
    name: "Arjun",
    sex: "Male",
    age: "27",
    priorities: ["Fitness & recovery"],
    concern_fitness: ["Low endurance", "Sore muscles after exercise"],
    exercise: "5 or more days",
    diet: "Vegan",
  });
  expect(asked).not.toContain("pregnancy");
  expect(asked).toEqual(expect.arrayContaining(["concern_fitness", "exercise"]));
  expect(asked).not.toContain("exercise_g");

  await unlock(page, "arjun.e2e@example.com");
  const concerns = await page.locator(CONCERN_TITLES).allInnerTexts();
  expect([...concerns].sort()).toEqual(["Endurance", "Muscle soreness"]);
  await expect(page.getByRole("heading", { name: "Before you start" })).toHaveCount(0);
});

test("person with no issues → short path, clean result", async ({ page }) => {
  const tracker = trackView(page);
  await startAssessment(page);
  const { asked, end } = await runAssessment(page, tracker, { sex: "Male", priorities: ["Energy"], concern_energy: ["Tired most of the day"] });
  expect(end).toBe("summary");
  // One priority: its concern question, then only the health-score facts, then safety.
  expect(asked.length).toBeLessThanOrEqual(24);
  for (const k of ["concern_sleep", "concern_stress", "concern_gut", "gut_freq"]) expect(asked).not.toContain(k);
  // The health score is asked for everyone, first.
  expect(asked.indexOf("sleep_hours")).toBeLessThan(asked.indexOf("concern_energy"));
  await unlock(page, "sam.e2e@example.com");
  await expect(page.locator(CONCERN_TITLES).first()).toHaveText("All-day tiredness");
  await expect(page.getByRole("heading", { name: "Before you start" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /View COMPLETE\+ on fuyl\.in/ })).toBeVisible();
});

test("thyroid medicine → consult note naming the right ingredients", async ({ page }) => {
  const tracker = trackView(page);
  await startAssessment(page);
  await runAssessment(page, tracker, { sex: "Male", health_gate: "Yes", conditions: ["Thyroid condition"], medications: ["Thyroid medicine"] });
  await unlock(page, "thyroid.e2e@example.com");
  await expect(page.getByText("Thyroid condition or medicine", { exact: true })).toBeVisible();
  await expect(page.getByText(/Relevant ingredients: KSM-66® Ashwagandha, Iodine, Selenium/)).toBeVisible();
  // The COMPLETE+ section flags the doctor check (emphasised when there's a consult note).
  await expect(page.getByText("Please check with your doctor before starting — see the safety note above.")).toBeVisible();
});

test("healthy ageing picked → its concern question and result", async ({ page }) => {
  const tracker = trackView(page);
  await startAssessment(page);
  const { asked } = await runAssessment(page, tracker, { sex: "Male", age: "58", priorities: ["Healthy ageing"], concern_ageing: ["Staying strong and active"] });
  expect(asked).toContain("concern_ageing");
  await unlock(page, "ageing.e2e@example.com");
  expect(await page.locator(CONCERN_TITLES).allInnerTexts()).toContain("Strength and mobility with age");
});

test("18-year-old → stop screen; fixing the age with Back continues", async ({ page }) => {
  const tracker = trackView(page);
  await startAssessment(page);
  const first = await runAssessment(page, tracker, { sex: "Male", age: "18" });
  expect(first.end).toBe("stopped");
  await expect(page.getByRole("heading", { name: "COMPLETE+ is made for adults" })).toBeVisible();

  tracker.reset();
  await page.getByRole("button", { name: "Previous question" }).click();
  await expect(page.locator("main form input:not([inert] *)")).toHaveValue("18");
  const second = await runAssessment(page, tracker, { age: "22", sex: "Male" });
  expect(second.end).toBe("summary");
});

test("pregnancy → stop screen, no product", async ({ page }) => {
  const tracker = trackView(page);
  await startAssessment(page);
  const { end } = await runAssessment(page, tracker, { sex: "Female", pregnancy: "I'm pregnant" });
  expect(end).toBe("stopped");
  // (The pregnancy question's "Why we ask" line uses the same words, so match the stop message itself.)
  await expect(page.getByText(/^COMPLETE\+ contains herbal extracts.*recommended during pregnancy/)).toBeVisible();
  await expect(page.getByRole("link", { name: /View COMPLETE\+|Explore FUYL/ })).toHaveCount(0);
});

test("nobody can flood a stranger's inbox: at most 3 report emails per address per day", async ({ browser }) => {
  test.setTimeout(420_000); // four full assessments back to back (~25 questions each)
  const victim = "flood.e2e@example.com";
  for (let i = 0; i < 4; i++) {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    const tracker = trackView(page);
    await startAssessment(page);
    await runAssessment(page, tracker, { sex: "Male" });
    await unlock(page, victim);
    if (i === 3) await expect(page.getByText(/couldn’t email you a copy this time/)).toBeVisible();
    await ctx.close();
  }
  const ctx = await browser.newContext();
  const mails = (await readMail(await ctx.newPage(), victim)).filter((m) => /wellness report is ready/.test(m.raw));
  expect(mails).toHaveLength(3);
  await ctx.close();
});
