import { expect, test } from "@playwright/test";
import { readMail, runAssessment, startAssessment, trackView, unlock } from "./helpers";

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
    diet: "Vegetarian",
    checkin: ["Feeling stressed or anxious", "Trouble sleeping"],
    diet_week: { "Protein — dal, paneer, curd or milk": "3–6× a week", "*": "Daily" },
    activity: "Mostly sitting",
    screen: "More than 8 hours",
    caffeine: "4 or more",
    stress: "High — I feel stretched thin",
    stress_impact: ["Sleep", "Focus"],
    sleep: "I have trouble falling asleep",
    sleep_hours: "5–6 hours",
    sleep_habits: ["Phone or laptop in bed", "A racing mind"],
    health_gate: "Yes",
    conditions: ["None of these"],
    medications: ["Sleep, anxiety or antidepressant medicine"],
  });
  expect(end).toBe("summary");
  expect(asked).toEqual(expect.arrayContaining(["pregnancy", "diet_week", "supplements", "stress_impact", "medications"]));
  // Periods aren't asked: none of her focus areas is women's wellness, energy or nutrient gaps.
  expect(asked).not.toContain("periods");

  await expect(page.getByRole("heading", { name: /Your report is ready, Riya/ })).toBeVisible();
  // The focus areas are shown plainly before the email step.
  await expect(page.getByRole("list", { name: "Your focus areas" })).toContainText("Stress");
  await unlock(page, "riya.e2e@example.com");

  await expect(page.getByRole("heading", { name: "Made for Riya" })).toBeVisible();

  // The report email went out over SMTP (captured by the test mail server).
  await expect.poll(async () => (await readMail(page, "riya.e2e@example.com")).some((m) => /Subject: Riya, your FUYL wellness report is ready/.test(m.raw))).toBe(true);
  await expect(page.getByRole("heading", { name: "Before you start" })).toBeVisible();
  await expect(page.getByText("Sleep, anxiety or antidepressant medicine", { exact: true })).toBeVisible();
  const areas = await page.locator("article h3").allInnerTexts();
  expect([...areas].sort()).toEqual(["Sleep", "Stress"]);
  await expect(page.getByText("You've been under high stress").first()).toBeVisible();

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

test("vegan runner → only fitness as a focus area, diet noted; no female-only questions or dairy row", async ({ page }) => {
  const tracker = trackView(page);
  await startAssessment(page);
  const { asked } = await runAssessment(page, tracker, {
    name: "Arjun",
    sex: "Male",
    age: "27",
    priorities: ["Fitness & recovery"],
    diet: "Vegan",
    checkin: ["Low energy or tiredness"],
    activity: "Intense training",
    training: ["Running / cycling / cardio"],
    sun: "Hardly any",
    energy: "I hit a slump some days",
    energy_when: "Mid-afternoon",
  });
  for (const k of ["pregnancy", "periods"]) expect(asked).not.toContain(k);
  expect(asked).toContain("training");

  await unlock(page, "arjun.e2e@example.com");
  const areas = await page.locator("article h3").allInnerTexts();
  expect(areas).toEqual(["Fitness & Recovery"]);
  // Low energy was ticked in the check-in: mentioned, not explored.
  expect(asked).not.toContain("energy");
  await expect(page.getByRole("heading", { name: "Also noticed in your answers" }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Before you start" })).toHaveCount(0);
});

test("person with no issues → short path, clean result", async ({ page }) => {
  const tracker = trackView(page);
  await startAssessment(page);
  const { asked, end } = await runAssessment(page, tracker, { sex: "Male", priorities: ["Energy"] });
  expect(end).toBe("summary");
  // Only what matters: no sleep, stress, gut or focus deep dives for someone who feels fine.
  // Includes location, height & weight, work, the diet grid, salt and supplements.
  expect(asked.length).toBeLessThanOrEqual(28);
  for (const k of ["sleep", "stress", "gut", "focus", "colds"]) expect(asked).not.toContain(k);
  await unlock(page, "sam.e2e@example.com");
  await expect(page.locator("article h3").first()).toHaveText("Energy");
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

test("healthy ageing picked → its deep dive and result (age alone doesn't open it)", async ({ page }) => {
  const tracker = trackView(page);
  await startAssessment(page);
  const { asked } = await runAssessment(page, tracker, { sex: "Male", age: "58", priorities: ["Healthy ageing"], ageing_signs: ["Stiff joints", "Concern about bone health"] });
  expect(asked).toContain("ageing_signs");
  await unlock(page, "ageing.e2e@example.com");
  expect(await page.locator("article h3").allInnerTexts()).toContain("Healthy Ageing");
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
  await expect(page.getByText(/aren’t recommended during pregnancy|aren't recommended during pregnancy/)).toBeVisible();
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
