import "server-only";
import { z } from "zod";

const schema = z.object({
  MONGODB_URI: z.string().min(1, "MONGODB_URI is required (run `npm run dev:db` locally)"),
  MONGODB_DB: z.string().default("fuyl_expert_portal"),
  /** Signs nothing directly; keys OTP hashes. 32+ random characters. */
  SESSION_SECRET: z.string().min(32, "SESSION_SECRET must be at least 32 characters"),
  /** 32 bytes, base64. Encrypts PAN and bank account numbers at rest. */
  PII_ENCRYPTION_KEY: z
    .string()
    .refine((v) => Buffer.from(v, "base64").length === 32, "PII_ENCRYPTION_KEY must be 32 bytes, base64-encoded"),
  APP_URL: z.string().url().default("http://localhost:3005"),
  /**
   * "meta" sends through the WhatsApp Business Cloud API, which every partner
   * (Interakt, AiSensy, Gupshup, WATI) is built on; "log" prints messages in development.
   */
  WHATSAPP_PROVIDER: z.enum(["log", "meta"]).default("log"),
  WHATSAPP_TOKEN: z.string().optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
  /** The WhatsApp Business Account: lists the approved templates for bulk sends. */
  WHATSAPP_BUSINESS_ACCOUNT_ID: z.string().optional(),
  /** Meta Graph API version. v21.0 is removed on 21 Jan 2027; keep this within Meta's supported versions. */
  WHATSAPP_API_VERSION: z.string().default("v26.0"),
  /** Any string you choose; type the same one in Meta's webhook "Verify token" box. */
  WHATSAPP_VERIFY_TOKEN: z.string().optional(),
  /** The Meta app's App secret (App settings → Basic), used to check each webhook's signature. */
  WHATSAPP_APP_SECRET: z.string().optional(),
  /**
   * The assessment's webhook (https://<assessment site>/api/whatsapp/webhook). Meta allows one webhook
   * URL per app, so updates that aren't the portal's (report message statuses, template reviews) are
   * forwarded there, still signed with the same app secret.
   */
  WHATSAPP_FORWARD_URL: z.preprocess((v) => (v === "" ? undefined : v), z.string().url().optional()),
  /** smtp://user:pass@host:587 (Amazon SES, SendGrid and Zoho ZeptoMail all offer SMTP). Unset: emails are logged in development. */
  EMAIL_SMTP_URL: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  /** Or the same SMTP server as separate values (e.g. smtp.gmail.com, 587, the account, an app password). */
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  /** Sender address; falls back to EMAIL_FROM, then SMTP_USER. */
  SMTP_FROM: z.string().optional(),
  /** Google service account key (JSON, or base64 of it) with Calendar access, for Meet links and invites. */
  GOOGLE_SERVICE_ACCOUNT_KEY: z.string().optional(),
  GOOGLE_CALENDAR_ID: z.string().default("primary"),
  /** Workspace user the service account acts as (domain-wide delegation); needed to invite guests and create Meet links. */
  GOOGLE_CALENDAR_SUBJECT: z.string().optional(),
  /** Store order webhooks. */
  STORE_WEBHOOK_SECRET: z.string().optional(),
  SHOPIFY_WEBHOOK_SECRET: z.string().optional(),
  /** Shopify Admin API: the store's admin domain (your-store.myshopify.com) and either a fixed Admin API token, or a Dev Dashboard app's client ID and secret. read_orders for order sync; write_discounts for creating codes. */
  SHOPIFY_STORE_DOMAIN: z.string().optional(),
  SHOPIFY_ADMIN_TOKEN: z.string().optional(),
  SHOPIFY_CLIENT_ID: z.string().optional(),
  SHOPIFY_CLIENT_SECRET: z.string().optional(),
  SHOPIFY_API_VERSION: z.string().default("2026-10"),
  /** Google sign-in for Calendar and Meet: an OAuth client (Web application) from Google Cloud. */
  /** cloudinary://API_KEY:API_SECRET@CLOUD_NAME. Set: uploads are stored in Cloudinary; empty: in MongoDB GridFS. */
  CLOUDINARY_URL: z.string().optional(),
  GOOGLE_OAUTH_CLIENT_ID: z.string().optional(),
  GOOGLE_OAUTH_CLIENT_SECRET: z.string().optional(),
  /** Bearer token for /api/cron (hold expiry, reminders, retries). */
  CRON_SECRET: z.string().optional(),
  /** Where the store's product page lives; recommendation links point here with the code applied. */
  STORE_URL: z.string().url().default("https://fuyl.in"),
  /** The FUYL assessment (MyFuel). Customers are asked to take it before their free consultation. */
  ASSESSMENT_URL: z.string().url().default("https://myfuel.fuyl.in/"),
  /** Shared with the assessment app (same value in both): lets a booking carry the visitor's wellness report. Unset or blank: bookings aren't linked. */
  /** Checked where it's used (assessment-share.ts): a value under 32 characters turns linking off with a warning instead of failing the build. */
  PARTNER_API_SECRET: z.preprocess((v) => (typeof v === "string" ? v.trim() || undefined : v), z.string().optional()),
  /** The Complete+ product page on the store; expert links and recommendations open it. */
  PRODUCT_PATH: z.string().startsWith("/").default("/products/fuyl-complete"),
  /** "true": demo mode (see isDemo). DEMO_PASSWORD puts the whole site behind a browser password prompt. */
  DEMO_MODE: z.string().optional(),
  DEMO_PASSWORD: z.string().optional(),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment: ${msg}. See .env.example.`);
  }
  cached = parsed.data;
  return cached;
}

/** The Complete+ product page, e.g. https://fuyl.in/products/fuyl-complete. */
export const productUrl = () => `${env().STORE_URL.replace(/\/$/, "")}${env().PRODUCT_PATH}`;

/** An expert's referral link: the product page with their ref kept for order attribution. */
export const productLink = (refSlug: string) => `${productUrl()}?ref=${encodeURIComponent(refSlug)}`;

/** The store link that applies an expert's code, e.g. https://fuyl.in/discount/FEOTSWEEKAR10. */
export const discountLink = (code: string) => `${env().STORE_URL.replace(/\/$/, "")}/discount/${encodeURIComponent(code)}`;

/** The link an expert shares: their discount link once they have a code, otherwise the product page with their ref. */
export const shareLink = (code: string | undefined, refSlug: string) => (code ? discountLink(code) : productLink(refSlug));

/** The assessment link, tagged so the assessment app can tell where people came from. */
export const assessmentLink = (medium: string) => {
  const u = new URL(env().ASSESSMENT_URL);
  u.searchParams.set("utm_source", "fuyl_experts");
  u.searchParams.set("utm_medium", medium);
  return u.toString();
};

/** Development conveniences (OTP shown on screen). Never true in production. */
export const isDev = () => process.env.NODE_ENV !== "production";

/**
 * Demo mode: a production build (e.g. on Vercel) that still behaves like
 * development for sign-in and messages: login codes appear on screen and
 * WhatsApp/email messages are only recorded. Anyone can sign in as any number,
 * so keep demo deployments behind DEMO_PASSWORD and never put real data in them.
 */
export const isDemo = () => /^(1|true|yes)$/i.test(process.env.DEMO_MODE ?? "");

/** Show login codes on screen and allow the "log" message provider. */
export const showCodes = () => isDev() || isDemo();
