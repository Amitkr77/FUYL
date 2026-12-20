import { test } from "@playwright/test";
import { E2E } from "./constants";
import { adminLogin } from "./helpers";

/**
 * Admins sign in with emailed one-time codes. Each role signs in once here and
 * the sessions are saved for the admin suite.
 */
test.describe.configure({ mode: "serial" });

test("reviewer signs in with an emailed code", async ({ page }) => {
  await adminLogin(page, "reviewer");
  await page.context().storageState({ path: E2E.authFile("reviewer") });
});

test("admin signs in with an emailed code", async ({ page }) => {
  await adminLogin(page, "admin");
  await page.context().storageState({ path: E2E.authFile("admin") });
});
