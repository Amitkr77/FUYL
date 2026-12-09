import { expect, type Page } from "@playwright/test";
import type { ClientQuestion, View } from "../src/flow/state";
import { E2E } from "./constants";

/**
 * Scripted answers by question key, using the labels users see. Grid
 * questions take one label for every row, or `{ rowLabel: label }` with a
 * `"*"` default.
 */
export type Script = Record<string, string | string[] | Record<string, string>>;

/**
 * Watch the app's own API responses to know which question is on screen —
 * the same information the UI renders, without coupling tests to markup.
 */
export function trackView(page: Page) {
  let view: View | null = null;
  page.on("response", async (res) => {
    if (!/\/api\/(session|answer|question|assist)/.test(res.url())) return;
    try {
      const body = await res.json();
      if (body?.state?.view) view = body.state.view as View;
    } catch {
      /* non-JSON */
    }
  });
  return { get: () => view, reset: () => (view = null) };
}

export async function startAssessment(page: Page, query = "") {
  await page.goto(`/${query}`);
  // No consent checkbox: starting is agreeing to the text shown under the buttons.
  await page.getByRole("button", { name: "Start the assessment" }).click();
  await page.waitForURL("**/q");
}

const NEUTRAL = ["Nothing else", "None of these — I feel good", "None of these", "All good", "No", "I feel energised", "I sleep well most nights", "Low — I feel balanced", "Comfortable and regular", "Rarely", "No, I feel sharp", "Never", "Non-vegetarian", "Lightly active", "15–30 minutes a day", "2–3", "4–5", "Under 4 hours", "0–1", "Every day", "Twice a week or more", "A few days", "None of these / doesn't apply", "None", "No / not sure", "Three regular meals", "Daily", "Yes"];

function neutralAnswer(q: ClientQuestion): string | string[] {
  if (q.type === "text") return "Sam";
  if (q.type === "number") return q.key === "height" ? "165" : q.key === "weight" ? "62" : "30";
  if (q.type === "grid") return "Daily";
  if (q.key === "country") return "Yes";
  const labels = (q.options ?? []).map((o) => o.label);
  const pick = NEUTRAL.find((n) => labels.includes(n)) ?? labels[0];
  return q.type === "multi" ? [pick] : pick;
}

/** Answer one question through the UI. */
export async function answer(page: Page, q: ClientQuestion, value: Script[string]) {
  // Wait for this question's card: the previous one animates out first, and two
  // typed questions in a row (height → weight) would otherwise fill the old card.
  await expect(page.getByRole("heading", { level: 1, name: q.prompt, exact: true })).toBeVisible();
  if (q.type === "grid") {
    const pick = (row: string) => (typeof value === "string" ? value : Array.isArray(value) ? value[0] : (value[row] ?? value["*"] ?? "Daily"));
    for (const r of q.rows ?? []) await page.getByRole("radiogroup", { name: r.label, exact: true }).getByRole("radio", { name: pick(r.label), exact: true }).click();
    await page.getByRole("button", { name: "Continue" }).click();
  } else if (q.type === "single" && q.display === "select") {
    await page.locator("main select:not([inert] *)").selectOption({ label: String(value) });
    await page.getByRole("button", { name: "Continue" }).click();
  } else if (typeof value === "object" && !Array.isArray(value)) {
    throw new Error(`Grid-style answer given for non-grid question ${q.key}`);
  } else if (q.type === "text" || q.type === "number") {
    await page.locator("main form input:not([inert] *)").fill(String(value));
    await page.getByRole("button", { name: "Continue" }).click();
  } else if (q.type === "single") {
    await page.getByRole("radio", { name: String(value), exact: true }).click();
  } else {
    for (const label of Array.isArray(value) ? value : [value]) await page.getByRole("checkbox", { name: label, exact: true }).click();
    await page.getByRole("button", { name: "Continue" }).click();
  }
}

/** Labels of the options a scripted/neutral answer picks. */
const labelsFor = (q: ClientQuestion, value: Script[string]) => (Array.isArray(value) ? value : [String(value)]);

/**
 * A card with several questions (e.g. sex + age, height + weight):
 * answer each one that's showing, then Continue once. Returns the extra keys answered.
 */
export async function answerCard(page: Page, lead: ClientQuestion, script: Script): Promise<string[]> {
  await expect(page.getByRole("heading", { level: 1, name: lead.prompt, exact: true })).toBeVisible();
  const items = [lead, ...(lead.companions ?? [])];
  const picked: Record<string, string[]> = {};
  const extra: string[] = [];
  for (const [i, q] of items.entries()) {
    const only = "onlyIf" in q ? q.onlyIf : undefined;
    if (only) {
      // Is it showing? It depends on the values picked above.
      const chosen = picked[only.key] ?? [];
      if (!chosen.some((v) => only.in.includes(v))) continue;
    }
    if (i > 0) extra.push(q.key);
    const value = script[q.key] ?? neutralAnswer(q);
    const group = i === 0 ? page.locator("form [role=group]:not([inert] *)").first() : page.getByRole("group", { name: q.prompt, exact: true }).first();
    if (q.type === "number" || q.type === "text") {
      await group.locator("input").fill(String(value));
    } else if (q.type === "single" && (q.display === "select" || (q.options?.length ?? 0) > 8)) {
      await group.locator("select").selectOption({ label: String(value) });
      picked[q.key] = [q.options!.find((o) => o.label === String(value))!.value];
    } else {
      const labels = labelsFor(q, value);
      for (const label of labels) await group.getByRole(q.type === "multi" ? "checkbox" : "radio", { name: label, exact: true }).first().click();
      picked[q.key] = labels.map((l) => q.options!.find((o) => o.label === l)!.value);
    }
  }
  await page.getByRole("button", { name: "Continue" }).click();
  return extra;
}

/**
 * Answer questions until the summary page or a stop screen. Returns the keys
 * asked, in order.
 */
export async function runAssessment(
  page: Page,
  tracker: ReturnType<typeof trackView>,
  script: Script = {},
  max = 60,
  /** Called with each question before it's answered (e.g. to take a screenshot). */
  onQuestion?: (q: ClientQuestion) => Promise<void>,
) {
  const asked: string[] = [];
  // Let the page's own initial "where am I?" request settle first.
  await page.waitForLoadState("networkidle");
  for (let i = 0; i < max; i++) {
    await expect
      .poll(() => (page.url().includes("/summary") ? "summary" : (tracker.get()?.kind ?? "loading")), { timeout: 15_000 })
      .not.toBe("loading");
    if (page.url().includes("/summary")) return { asked, end: "summary" as const };
    const view = tracker.get()!;
    if (view.kind === "stopped") return { asked, end: "stopped" as const, view };
    if (view.kind === "complete") {
      await page.waitForURL("**/summary");
      return { asked, end: "summary" as const };
    }
    const q = view.question;
    asked.push(q.key);
    if (onQuestion) await onQuestion(q);
    tracker.reset();
    if (q.companions?.length) asked.push(...(await answerCard(page, q, script)));
    else await answer(page, q, script[q.key] ?? neutralAnswer(q));
    // Moved on = the summary, or a view that isn't this same question (a late
    // response re-reporting the old question must not count).
    await expect
      .poll(
        () => {
          if (page.url().includes("/summary")) return true;
          const v = tracker.get();
          return v !== null && !(v.kind === "question" && v.question.key === q.key);
        },
        { timeout: 15_000 },
      )
      .toBe(true);
  }
  throw new Error(`Assessment did not finish within ${max} questions`);
}

/**
 * Request from INSIDE the browser, so the app's Secure, httpOnly cookies are
 * sent exactly as for a real user (Playwright's API client won't send Secure
 * cookies over plain http in the test environment).
 */
export async function browserFetch(page: Page, path: string, init: { method?: string; body?: unknown } = {}) {
  return page.evaluate(
    async ({ path, init }) => {
      const res = await fetch(path, {
        method: init.method ?? "GET",
        headers: init.body ? { "Content-Type": "application/json" } : undefined,
        body: init.body ? JSON.stringify(init.body) : undefined,
        redirect: "manual",
      });
      return { status: res.status, type: res.type, contentType: res.headers.get("content-type") ?? "", text: res.type === "opaqueredirect" ? "" : await res.text() };
    },
    { path, init },
  );
}

/** Open the optional "Review or change your answers" section on the summary page. */
export async function openReview(page: Page) {
  const toggle = page.getByText("Review or change your answers");
  if (!(await page.locator("details[open]").count())) await toggle.click();
}

export async function unlock(page: Page, email: string) {
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "See my report" }).click();
  await page.waitForURL("**/result/**", { timeout: 20_000 });
}

type Mail = { to: string[]; raw: string; at: number };

/** Emails the fake SMTP server received for an address, newest first. */
export async function readMail(page: Page, to: string): Promise<Mail[]> {
  const res = await page.request.get(`http://127.0.0.1:${E2E.storePort}/__mail?to=${encodeURIComponent(to)}`);
  return (await res.json()) as Mail[];
}

/** Wait for the newest sign-in code email sent after `since`, and return the code. */
export async function readOtp(page: Page, to: string, since: number): Promise<string> {
  let code: string | null = null;
  await expect
    .poll(
      async () => {
        const mail = (await readMail(page, to)).find((m) => m.at >= since && /sign-in code/i.test(m.raw));
        const match = mail?.raw.match(/^Subject: (\d{3}) (\d{3}) is your FUYL admin sign-in code/m);
        code = match ? match[1] + match[2] : null;
        return code;
      },
      { timeout: 15_000 },
    )
    .not.toBeNull();
  return code!;
}

/** Sign in the way a real admin does: email → one-time code from the inbox. */
export async function adminLogin(page: Page, who: "admin" | "reviewer") {
  const user = E2E[who];
  await page.goto("/admin/login");
  const since = Date.now() - 1000;
  await page.getByLabel("Work email").fill(user.email);
  await page.getByRole("button", { name: "Email me a sign-in code" }).click();
  await expect(page.getByLabel("6-digit code")).toBeVisible();
  const code = await readOtp(page, user.email, since);
  await page.getByLabel("6-digit code").fill(code);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/admin$/);
}
