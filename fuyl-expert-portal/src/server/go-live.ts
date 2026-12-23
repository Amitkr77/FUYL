import "server-only";
import { calendarReady } from "./calendar";
import { connectDB } from "./db";
import { env, isDemo } from "./env";
import { emailConfigured } from "./messaging";
import type { Profession } from "@/lib/domain/types";
import { PROFESSION_LABEL } from "@/lib/format";
import { AdminModel, ExpertModel, PlanModel } from "./models";
import { loadSettings } from "./settings";
import { shopifyConfigured } from "./shopify-discounts";

/** The sample admins and experts that `npm run seed` creates (all on made-up 98765 000xx numbers). */
export const SAMPLE_PHONE = /^\+9198765000\d\d$/;

export interface GoLiveCheck {
  label: string;
  ok: boolean;
  /** What to do when it isn't ok. */
  fix: string;
  /** Must be fixed before real people use the site (the rest are strongly recommended). */
  required: boolean;
}

/**
 * What still stands between this deployment and real use. Read from the
 * running site's own settings, so it shows what Vercel actually has.
 */
export async function goLiveChecks(): Promise<GoLiveCheck[]> {
  const e = env();
  await connectDB();
  const settings = await loadSettings();
  const covered = new Set((await PlanModel.distinct("categories")) as string[]);
  const uncovered = (Object.keys(PROFESSION_LABEL) as Profession[]).filter((p) => !covered.has(p));
  const [sampleAdmins, realSuperAdmins, sampleExperts] = await Promise.all([
    AdminModel.countDocuments({ active: true, phone: SAMPLE_PHONE }),
    AdminModel.countDocuments({ active: true, role: "super_admin", phone: { $not: SAMPLE_PHONE } }),
    ExpertModel.countDocuments({ phone: SAMPLE_PHONE }),
  ]);
  const appUrl = e.APP_URL;
  return [
    {
      label: "Demo mode is off",
      ok: !isDemo(),
      fix: "Remove DEMO_MODE in Vercel. While it's on, sign-in codes show on screen, so anyone can sign in as anyone.",
      required: true,
    },
    {
      label: "Site is open to the public",
      ok: !e.DEMO_PASSWORD,
      fix: "Remove DEMO_PASSWORD in Vercel, so customers and experts don't get a password prompt.",
      required: true,
    },
    {
      label: "Site address is set",
      ok: /^https:\/\//.test(appUrl) && !/localhost|127\.0\.0\.1/.test(appUrl),
      fix: "Set APP_URL in Vercel to the public https address (links in messages use it).",
      required: true,
    },
    {
      label: "A real super admin exists",
      ok: realSuperAdmins > 0,
      fix: 'Run npm run admin:create -- <your mobile> "<your name>" --super, or add yourself in Admin → Team as a super admin.',
      required: true,
    },
    {
      label: "Sample admins are removed",
      ok: sampleAdmins === 0,
      fix: "Run npm run data:clear-test -- --apply, or deactivate Riya and Arun (98765 00009 / 00008) in Admin → Team.",
      required: true,
    },
    {
      label: "Sample experts and test data are removed",
      ok: sampleExperts === 0,
      fix: "Run npm run data:clear-test -- --apply to clear the sample experts, bookings, orders and payouts.",
      required: true,
    },
    {
      label: "Every profession has a commission plan",
      ok: uncovered.length === 0,
      fix: `No plan covers ${uncovered.map((p) => PROFESSION_LABEL[p]).join(", ")}, so those experts see no commercials at signup. In Commission plans, edit a plan and tick them.`,
      required: true,
    },
    {
      label: "WhatsApp sends messages",
      ok: e.WHATSAPP_PROVIDER === "meta" && Boolean(e.WHATSAPP_TOKEN && e.WHATSAPP_PHONE_NUMBER_ID),
      fix: "Set WHATSAPP_PROVIDER=meta, WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID in Vercel. Sign-in codes can't be delivered without it.",
      required: true,
    },
    {
      label: "Email sends messages",
      ok: emailConfigured(e),
      fix: "Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and SMTP_FROM in Vercel.",
      required: true,
    },
    {
      label: "Scheduled jobs are protected",
      ok: Boolean(e.CRON_SECRET),
      fix: "Set CRON_SECRET in Vercel (any long random string).",
      required: true,
    },
    {
      label: "WhatsApp delivery receipts and replies",
      ok: Boolean(e.WHATSAPP_VERIFY_TOKEN && e.WHATSAPP_APP_SECRET),
      fix: "Set WHATSAPP_VERIFY_TOKEN and WHATSAPP_APP_SECRET in Vercel and register the webhook in Meta.",
      required: false,
    },
    {
      label: "Uploads stored in Cloudinary",
      ok: Boolean(e.CLOUDINARY_URL),
      fix: "Set CLOUDINARY_URL in Vercel. Without it, documents are stored in the database.",
      required: false,
    },
    {
      label: "Store orders arrive",
      ok: Boolean(e.STORE_WEBHOOK_SECRET || e.SHOPIFY_WEBHOOK_SECRET),
      fix: "Set SHOPIFY_WEBHOOK_SECRET in Vercel and add the order webhooks in Shopify, so expert commission is tracked.",
      required: false,
    },
    {
      label: "Shopify discount codes",
      // Off by default (the team creates codes by hand); only a problem when switched on without a connection.
      ok: !settings.shopifyAutoCodes || shopifyConfigured(),
      fix: "Automatic codes are switched on in Settings, but Shopify isn't connected. Set SHOPIFY_STORE_DOMAIN and SHOPIFY_ADMIN_TOKEN in Vercel, or switch it off.",
      required: false,
    },
    {
      label: "Google Meet links",
      ok: await calendarReady(),
      fix: "Connect a Google account in Admin → Settings, so confirmed calls get a Meet link automatically.",
      required: false,
    },
  ];
}
