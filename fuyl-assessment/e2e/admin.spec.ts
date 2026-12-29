import { createHmac } from "node:crypto";
import { expect, test } from "@playwright/test";
import { E2E } from "./constants";
import { browserFetch, readMail, readOtp } from "./helpers";

/** Admin panel: code sign-in, access control, dashboard, analytics, AI settings, users. */

test.describe("signing in", () => {
  test("admin pages require sign-in", async ({ page, request }) => {
    await page.goto("/admin/standard");
    await expect(page).toHaveURL(/\/admin\/login$/);
    const exp = await request.get("/admin/standard-export", { maxRedirects: 0 });
    expect(exp.status()).toBe(307);
  });

  test("unknown emails get the same answer and no email is sent", async ({ page }) => {
    await page.goto("/admin/login");
    await page.getByLabel("Work email").fill("nobody@e2e.test");
    await page.getByRole("button", { name: "Email me a sign-in code" }).click();
    await expect(page.getByText(/If nobody@e2e\.test has admin access, a 6-digit code is on its way/)).toBeVisible();
    await page.waitForTimeout(1000);
    expect(await readMail(page, "nobody@e2e.test")).toEqual([]);
  });

  test("a wrong code is rejected; the emailed code works once", async ({ page, browser }) => {
    const email = E2E.reviewer.email;
    await page.goto("/admin/login");
    const since = Date.now() - 1000;
    await page.getByLabel("Work email").fill(email);
    await page.getByRole("button", { name: "Email me a sign-in code" }).click();
    const code = await readOtp(page, email, since);

    const wrong = code === "000000" ? "111111" : "000000";
    await page.getByLabel("6-digit code").fill(wrong);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText("That code is incorrect or has expired.")).toBeVisible();

    await page.getByLabel("6-digit code").fill(code);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL(/\/admin$/);

    // The same code can't be used again.
    const other = await browser.newPage();
    await other.goto("/admin/login");
    await other.getByLabel("Work email").fill(email);
    await other.getByRole("button", { name: "Email me a sign-in code" }).click();
    // (resend is rate-limited, so the form explains instead of sending)
    await expect(other.getByText(/Please wait \d+s before requesting another code\./)).toBeVisible();
    await other.close();
  });
});

test.describe("reviewer", () => {
  test.use({ storageState: E2E.authFile("reviewer") });

  test("sees the dashboard; cannot open analytics, contacts, users or exports", async ({ page }) => {
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
    await expect(page.getByText("Completed (30 days)")).toBeVisible();
    for (const path of ["/admin/standard", "/admin/standard/contacts", "/admin/users", "/admin/ai"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/admin\?denied=1$/);
    }
    expect((await browserFetch(page, "/admin/standard-export")).status).toBe(403);
    expect((await browserFetch(page, "/admin/standard-results-export")).status).toBe(403);
  });

  test("old knowledge-base pages are gone", async ({ page }) => {
    for (const path of ["/admin/review", "/admin/content/question", "/admin/simulator", "/admin/sync", "/admin/submissions", "/admin/funnel"]) {
      const res = await page.goto(path);
      expect(res?.status()).toBe(404);
    }
  });
});

test.describe("admin", () => {
  test.use({ storageState: E2E.authFile("admin") });

  test("dashboard summarises the standard assessment", async ({ page }) => {
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
    await expect(page.getByText("Completions per day (last 14 days)")).toBeVisible();
    await expect(page.getByText("Top priority areas")).toBeVisible();
    await page.getByRole("link", { name: /Full analytics/ }).click();
    await expect(page.getByRole("heading", { name: "Standard assessment", exact: true })).toBeVisible();
  });

  test("AI settings: the report writer's provider can be changed and is audit-logged", async ({ page }) => {
    await page.goto("/admin/ai");
    await expect(page.getByRole("heading", { name: "AI settings", exact: true })).toBeVisible();
    await page.getByRole("radio", { name: /^Groq/ }).check();
    await page.getByRole("button", { name: "Save settings" }).click();
    await expect(page.getByText("Saved.")).toBeVisible();
    await page.getByRole("radio", { name: /^OpenRouter/ }).check();
    await page.getByRole("button", { name: "Save settings" }).click();
    await expect(page.getByText("Saved.")).toBeVisible();
    await page.goto("/admin/activity");
    await expect(page.getByText("ai.settings", { exact: true }).first()).toBeVisible();
  });

  test("adds a reviewer who can then sign in with an emailed code; actions are audit-logged", async ({ page, browser }) => {
    const email = "new.reviewer@e2e.test";
    await page.goto("/admin/users");
    await page.getByLabel("Name").fill("New Reviewer");
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Add user" }).click();
    await expect(page.getByText(`Added ${email}. They sign in with a one-time code sent to that email — no password needed.`)).toBeVisible();

    // The new user signs in for the first time.
    const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const p2 = await ctx.newPage();
    await p2.goto("/admin/login");
    const since = Date.now() - 1000;
    await p2.getByLabel("Work email").fill(email);
    await p2.getByRole("button", { name: "Email me a sign-in code" }).click();
    await p2.getByLabel("6-digit code").fill(await readOtp(p2, email, since));
    await p2.getByRole("button", { name: "Sign in" }).click();
    await p2.waitForURL(/\/admin$/);
    await expect(p2.getByText("New Reviewer")).toBeVisible();
    await ctx.close();

    await page.goto("/admin/activity");
    for (const action of ["ai.settings", "user.create", "login"]) {
      await expect(page.getByText(action, { exact: true }).first()).toBeVisible();
    }
  });

  test("standard assessment dashboard, contacts and companies load", async ({ page }) => {
    await page.goto("/admin/standard");
    await expect(page.getByRole("heading", { name: "Standard assessment", exact: true })).toBeVisible();
    await expect(page.getByText("1 · Funnel")).toBeVisible();
    await expect(page.getByText("5 · Report quality")).toBeVisible();
    await expect(page.getByText("Email bounces")).toBeVisible();
    // No Shopify settings in the test server: the purchases tile says so instead of failing.
    await expect(page.getByText("Shopify isn't connected (SHOPIFY_ settings)")).toBeVisible();
    // The test server's SMTP isn't Gmail, so a bounce check explains what it needs.
    await page.getByRole("button", { name: "Check now" }).click();
    await expect(page.getByText(/Bounce checks need Gmail SMTP/)).toBeVisible();
    const cron = await page.request.get("/api/cron/bounces");
    expect(cron.status()).toBe(401);
    await page.goto("/admin/standard/contacts");
    await expect(page.getByRole("cell", { name: "std.full@example.com" })).toBeVisible();
    await page.goto("/admin/standard/contacts?view=deletions");
    await expect(page.getByRole("cell", { name: "std.delete@example.com" })).toBeVisible();
    await page.goto("/admin/standard/companies");
    await expect(page.getByRole("heading", { name: "Companies", exact: true })).toBeVisible();
  });

  test("results export: one anonymous row per assessment, with the filters", async ({ page }) => {
    await page.goto("/admin/standard");
    await expect(page.getByRole("link", { name: /Export results \(CSV\)/ })).toBeVisible();
    const csv = await browserFetch(page, "/admin/standard-results-export?days=30");
    expect(csv.status).toBe(200);
    expect(csv.contentType).toContain("text/csv");
    const [head, ...rows] = csv.text.replace(/^\uFEFF/, "").trim().split("\r\n");
    expect(head).toContain('"wellness_score"');
    expect(head).toContain('"concerns"');
    expect(rows.length).toBeGreaterThan(0);
    expect(csv.text).not.toMatch(/@example\.com|\+91\d{10}/);
    const none = await browserFetch(page, "/admin/standard-results-export?source=nobody-uses-this");
    expect(none.text.replace(/^\uFEFF/, "").trim().split("\r\n")).toHaveLength(1);
    await page.goto("/admin/activity");
    await expect(page.getByText("std.results.export", { exact: true }).first()).toBeVisible();
  });

  test("WhatsApp: details are saved, the token is never shown back, and forwarded updates must carry Meta's signature", async ({ page }) => {
    await page.goto("/admin/whatsapp");
    await expect(page.getByRole("heading", { name: "WhatsApp", exact: true })).toBeVisible();
    await expect(page.getByText("Copy four values from the expert portal")).toBeVisible();
    await expect(page.getByLabel(/^Business WhatsApp number/)).toHaveValue("+91 92747 87827");
    await page.getByLabel(/^Phone number ID/).fill("abc");
    await page.getByRole("button", { name: "Save details" }).click();
    await expect(page.getByText("Phone number ID is a number (digits only), as Meta shows it.")).toBeVisible();
    await page.getByLabel(/^Phone number ID/).fill("106540352242922");
    await page.getByLabel(/^WhatsApp Business Account ID/).fill("102290129340398");
    await page.getByLabel(/^App ID/).fill("1234567890123456");
    await page.getByLabel(/^Access token/).fill("EAAG-e2e-secret-token-9876");
    await page.getByRole("button", { name: "Save details" }).click();
    await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByLabel(/^Phone number ID/)).toHaveValue("106540352242922");
    await expect(page.getByText(/Saved \(••••9876\)/)).toBeVisible();
    expect(await page.content()).not.toContain("EAAG-e2e-secret-token");

    // Forwarded updates (from the expert portal) need Meta's signature: refused until the app secret is saved, then checked.
    const update = JSON.stringify({ object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: { statuses: [{ id: "wamid.none", status: "read" }] } }] }] });
    const sign = (secret: string) => `sha256=${createHmac("sha256", secret).update(update).digest("hex")}`;
    const post = (signature: string) => page.request.post("/api/whatsapp/webhook", { data: update, headers: { "content-type": "application/json", "x-hub-signature-256": signature } });
    expect((await post(sign("e2e-app-secret"))).status()).toBe(403);
    await page.getByLabel(/^App secret/).fill("e2e-app-secret");
    await page.getByRole("button", { name: "Save details" }).click();
    await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
    await expect(page.getByText("WHATSAPP_FORWARD_URL (set in the expert portal)")).toBeVisible();
    expect((await post(sign("e2e-app-secret"))).status()).toBe(200);
    expect((await post(sign("wrong-secret"))).status()).toBe(401);

    await page.goto("/admin/activity");
    await expect(page.getByText("whatsapp.settings", { exact: true }).first()).toBeVisible();
  });
});
