# FUYL Expert Partner Portal

The portal where nutritionists, dietitians, doctors, trainers, yoga instructors and coaches join FUYL, take Free Consultation leads, share their code and link, and see what they earn. It also contains the FUYL admin panel and the store, WhatsApp, email and calendar integrations. Built from *FUYL Expert Partner Portal — Product Spec v1* and the UI designs.

**Stack:** Next.js 16.5 (App Router, Cache Components, Turbopack) · React 19.3 · TypeScript · Tailwind CSS 4 · shadcn/ui on Base UI · MongoDB with Mongoose 9 · nodemailer · lucide · sonner · zod · Vitest.

## Run it

```bash
npm install
cp .env.example .env.local   # then fill in SESSION_SECRET and PII_ENCRYPTION_KEY (commands are in the file)
npm run dev:db               # local MongoDB on port 27021, data kept in .data/mongo; seeds on first start
npm run dev                  # http://localhost:3005 (second terminal)
npm run cron                 # optional third terminal: holds, reminders and retries every minute
```

Sample sign-ins (the OTP shows in a toast and in the server console in development):

| Who | Where | Mobile |
|---|---|---|
| Ananya Rao, expert | `/login` | 98765 00001 |
| Riya, super admin | `/admin/login` | 98765 00009 |
| Arun, admin | `/admin/login` | 98765 00008 |

Any other 10-digit number at `/login` starts a new expert signup at `/join`.

Other commands:

```bash
npm test                     # domain tests (slots, commission, attribution, TDS, templates, reports, signup)
npm run typecheck
npm run lint
npm run build
npm run seed                 # add plans, agreement, settings and sample data if missing
npm run seed -- --reset      # wipe the database and reseed (refused when NODE_ENV=production)
npm run seed -- --no-sample  # plans, agreement and settings only, for a real database
npm run admin:create -- 9123456789 "Riya Sharma" --super --email riya@fuyl.in   # first super admin
npm run cron -- --once       # run the scheduled job once
```

`npm run dev:db` is only for development. With a real MongoDB (Atlas or self-hosted), set `MONGODB_URI`, run `npm run seed -- --no-sample` once, then `npm run admin:create` for the first super admin. After that, super admins add the team in Admin → Team.

On Windows, run tests with `npm test` and not with `npx vitest`. The script starts Vitest from the true-cased path (`D:\…`); a lower-case `d:\` makes every suite fail with `reading 'config'`.

## Environment

Every variable is described in [.env.example](.env.example).

| Variable | What it's for |
|---|---|
| `MONGODB_URI`, `MONGODB_DB` | Database connection. `MONGODB_DB` defaults to `fuyl_expert_portal`. |
| `SESSION_SECRET` | At least 32 characters. Keys the OTP hashes. |
| `PII_ENCRYPTION_KEY` | 32 random bytes, base64. Encrypts PAN and bank account numbers (AES-256-GCM) and keys customer phone/email hashes. **Losing it makes saved PAN and account numbers unreadable;** keep it in your secrets manager. |
| `APP_URL` | Public URL, used in links in messages. |
| `WHATSAPP_PROVIDER` | `log` prints messages to the console (development). `meta` sends through the WhatsApp Cloud API with `WHATSAPP_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID`. **With `log` in production nothing is sent, so nobody can sign in.** |
| `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET` | Meta webhook at `/api/webhooks/whatsapp`: delivery and read receipts, failures, and replies (shown under Admin → Messages and emailed to the support address). |
| `WHATSAPP_API_VERSION` | Meta Graph API version, default `v26.0`. Meta removes old versions (v21.0 on 21 Jan 2027), so keep it current. |
| `WHATSAPP_FORWARD_URL` | The assessment's webhook, `https://<assessment site>/api/whatsapp/webhook`. Meta allows one webhook URL per app, so status updates for the assessment's report messages and template review results are forwarded there, signed as Meta sent them. |
| `EMAIL_SMTP_URL`, `EMAIL_FROM`, or `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Transactional email over SMTP (either form). Empty: printed to the console in development, failed (and retried) in production. |
| `CLOUDINARY_URL` | Where uploaded documents and content files are kept: Cloudinary, as private assets. Empty: MongoDB GridFS. |
| `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` | Lets a super admin connect a Google account in Admin → Settings, so confirming a call creates the Meet link and calendar invite. |
| `GOOGLE_SERVICE_ACCOUNT_KEY`, `GOOGLE_CALENDAR_ID`, `GOOGLE_CALENDAR_SUBJECT` | The Google Workspace alternative (service account); used instead of the connected account when set. With neither, admins paste a meeting link when confirming. |
| `SHOPIFY_WEBHOOK_SECRET`, `STORE_WEBHOOK_SECRET` | Signing secrets for the order webhooks. |
| `SHOPIFY_STORE_DOMAIN`, `SHOPIFY_ADMIN_TOKEN`, `SHOPIFY_API_VERSION` | Creates and updates each expert's discount codes in Shopify. Empty: codes are recorded but must be made in Shopify by hand. |
| `CRON_SECRET` | Bearer token for `/api/cron`. Required in production. |
| `STORE_URL` | The store (default `https://fuyl.in`). |
| `PRODUCT_PATH` | The Complete+ product page that expert links and recommendations open (default `/products/fuyl-complete`). |
| `DEMO_MODE`, `DEMO_PASSWORD` | `DEMO_MODE=true` makes a production deployment behave like development for sign-in: codes appear on screen and WhatsApp/email are only recorded (see Admin → Messages). A banner says so on every page. `DEMO_PASSWORD` puts the whole site behind the browser's password prompt (any username), except the webhooks and `/api/cron`, which have their own secrets. **In demo mode anyone who gets past the password can sign in as any expert or admin; never put real data in it.** |

## Deploy a demo on Vercel

The local database (`npm run dev:db`) can't run on Vercel, so the demo uses MongoDB Atlas.

1. **Database.** Create a free Atlas cluster (M0) in the Mumbai region (`ap-south-1`). Under *Database Access* add a user; under *Network Access* allow `0.0.0.0/0` (Vercel has no fixed IPs). Copy the connection string, e.g. `mongodb+srv://user:pass@cluster0.xxxx.mongodb.net/`.
2. **Sample data.** From this folder, seed Atlas once (the shell variable wins over `.env.local`):
   ```powershell
   $env:MONGODB_URI="mongodb+srv://…"; npm run seed
   ```
   Use the **same** `PII_ENCRYPTION_KEY` here and on Vercel, or the seeded bank details can't be read.
3. **Project.** In Vercel, import the repository and set **Root Directory** to `fuyl-expert-portal`. Framework, build and install commands are detected; `vercel.json` pins the Mumbai region (`bom1`) and a daily cron. Or from this folder: `npx vercel` (first `npx vercel login`).
4. **Environment variables** (Production):

   | Variable | Value |
   |---|---|
   | `MONGODB_URI` | the Atlas string |
   | `SESSION_SECRET` | 32+ random characters |
   | `PII_ENCRYPTION_KEY` | the same key used to seed |
   | `APP_URL` | the Vercel URL, e.g. `https://fuyl-expert-portal.vercel.app` |
   | `DEMO_MODE` | `true` |
   | `DEMO_PASSWORD` | a password to share with testers |
   | `CRON_SECRET` | any long random string (Vercel Cron sends it automatically) |
   | `STORE_WEBHOOK_SECRET` | any long random string |

   Generate random values with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.
5. **Deploy**, open the URL, enter the site password, and sign in with the sample numbers above.

Limits on Vercel:
- **Uploads are capped at 4 MB** (documents and content), because Vercel functions accept at most 4.5 MB per request. Locally they stay 10 MB and 50 MB.
- **The cron runs once a day on Vercel's Hobby plan, which is not enough for real use.** With one run at 9 am IST, day-before reminders and outcome prompts still go out (they catch up), but 1-hour reminders are mostly missed and unconfirmed holds and expired requests are handled up to a day late. Before going live, either move to Vercel Pro and change the schedule in `vercel.json` to `*/5 * * * *`, or keep Hobby and call `/api/cron` every 5 minutes from a free outside scheduler (for example cron-job.org) with the header `Authorization: Bearer <CRON_SECRET>`.
- **Sign-in rate limits are per server instance,** so they are looser than the numbers say.

## What's here

### Expert portal and visitors

| Route | Screen |
|---|---|
| `/login` | Mobile number → 6-digit WhatsApp OTP. New numbers get a draft profile and go to `/join`; approved experts go to `/dashboard`. |
| `/join` | Open to everyone: signed out, it starts with the mobile number step. Then the five-step signup: profile (email confirmed by link), documents, agreement and commercials (e-accepted with an OTP), payout details, send for FUYL review. |
| `/dashboard` | Today's earnings, month so far, leads, 30-day funnel, today's consultations, latest orders, code and link. |
| `/consultations` | Weekly hours, booking rules, days off and extra hours, slot board, consultations with outcome logging, notes and Recommend. |
| `/earnings` | Pending, approved, reversed, next payout (TDS worked out on the yearly threshold); day-by-day table; CSV; payout history with statements; sharing; Recommend. |
| `/earnings/statements/[id]` | Monthly statement: order lines, returns deducted, TDS, UTR. Only the expert's own. |
| `/content` | Upload content (image, PDF or video up to 50 MB, or a link) with where FUYL may use it and a declaration; see review status; re-submit after changes. |
| `/recommend`, `/profile`, `/profile/edit` | Recommend to a client (WhatsApp with a tracked `/go/[id]` link); profile, agreement record and re-acceptance, payout details. |
| `/book` | Public booking: pooled slots, OTP, goals, consent; the slot is held for the configured hours. |
| `/booking/[token]` | Visitor accepts or declines a new time FUYL offered. One use. |
| `/feedback/[id]` | Visitor rates a completed call. One per call. |
| `/help` | Customer help form: what went wrong (six topics), message, email for the reply, optional phone. With `?ref=<booking id>` (every booking email, the booking confirmation screen, the new-time and feedback pages link to it) it shows the consultation and fills in their details. Sends the customer an acknowledgement with a reference (`FUYL-XXXXXX`) and the support inbox a copy; replies to either email reach the other side. Honeypot and rate limits (10 an hour per network, 5 per email). |
| `/verify-email/[token]` | Confirms an expert's email (48 hours). |

### Admin panel (`/admin`)

Sign-in is a WhatsApp OTP to a number on the team list. Admins run the day to day; **super admins** also approve payout batches, download bank details, change plans, agreements, settings and the team.

| Page | What it does |
|---|---|
| Overview | KPIs, what needs attention, which integrations are connected. |
| Applications, Experts | Review applications with documents (downloads are logged), approve with a plan and code (welcome WhatsApp and email), request changes, reject. Search experts; pause, suspend (signs them out), reinstate; change plan, extra codes; edit profile and availability on their behalf; funnel, earnings and payout history. |
| Consultation queue | New requests with waiting time and hold status. Assign or reassign (free experts first, then language and goals; override when agreed by phone), confirm (Calendar + Meet, or a pasted link), offer a new time, cancel, mark outcomes. Every step messages the visitor and expert. |
| Support | Help requests from `/help`: New, In progress, Resolved. Joining problems around the call time (an hour before to six hours after, or with no booking linked) are marked **Urgent**, listed first and also sent to the alert WhatsApp number. Each request shows the customer and the consultation (link to the queue and the expert); reply by email (sent from the app, optionally marking it resolved), internal notes and status changes are kept in its history. The support address and promised reply time are in Settings (default `admin@fuyl.in`, "1 working day"). |
| Content review | Claims checklist (all four required to approve), comments, ask for changes, mark where it's published, archive. |
| Orders | Every store order with the rule that credited an expert; filter; change attribution with a logged reason (not once it's in a payout). |
| Payouts | Prepare the month's batch (approved commission past the return window; returns after payment deducted; experts on an old agreement, without payout details or below the minimum are held back with the reason) → a super admin approves → download the bank CSV → mark each paid with its UTR (or paste many) or failed (it rolls into next month). Experts get a statement and WhatsApp. |
| Commission plans | Plans with version history. Editing makes a new version that applies to new orders only; orders keep the commission frozen when they came in. |
| Agreements | Versions, who has accepted which; publishing a new version emails every active expert and holds their payouts until they accept. |
| Templates, Messages | Edit every WhatsApp and email text (variables checked; record Meta's approved template name and parameter order); send yourself a test. See every message sent and retry failures. |
| Reports | 30 days by profession, expert scorecard, auto-flags with suggested actions, recommendations for FUYL. |
| Audit log, Team, Settings | Every change with who made it; the team and roles; programme settings (hold hours, confirmation promise, attribution window, TDS rate and threshold, payout day, alert contacts). |

### Integrations

**Store orders.** Two webhook endpoints feed `ingestOrderEvent`, which attributes the order and fixes its commission. Attribution order: the expert's code → their referral link → the visitor had a consultation with them within the attribution window → a repeat customer of theirs. An expert's own orders are never credited. Customer phone, email and address are kept only as keyed hashes. Each delivery id is processed once.

- **FUYL assessment (wellness reports):** with `PARTNER_API_SECRET` set to the same value in both apps, the report's "Book a Free Consultation" button opens `/book?ar=<hand-off>`: the form is prefilled and "Share my FUYL Wellness Report" starts ticked. A visitor who books without it is matched by their verified phone and asked on the confirmation screen. The assigned expert sees a summary under Consultations → Wellness report (scores, focus areas, health flags) and can open the full PDF through a link that lasts 10 minutes; the assessment logs each opening. Access ends 14 days after the call, or as soon as the visitor asks the assessment to delete their data. The report never leaves the assessment app's database.
- **Shopify:** `POST /api/webhooks/shopify`, signed with `SHOPIFY_WEBHOOK_SECRET` (`X-Shopify-Hmac-Sha256`). Subscribe to `orders/create`, `fulfillments/create`, `fulfillments/update` (delivered), `orders/cancelled` and `refunds/create`. Net value is the subtotal after discounts, less tax when prices include tax. The referral comes from a `ref` cart attribute or `?ref=` on the landing page.
- **Any other store:** `POST /api/webhooks/orders` with `X-FUYL-Signature: hex(HMAC-SHA256(raw body, STORE_WEBHOOK_SECRET))`:

```json
{ "id": "evt_123", "type": "order.placed",
  "order": { "id": "FY100231", "placedAt": "2026-12-19T10:00:00+05:30",
             "customer": { "firstName": "Priya", "city": "Pune", "phone": "+919800000000", "email": "p@example.com", "address": "..." },
             "product": "FUYL Complete+", "units": 1, "netValue": 1499, "code": "ANANYA10", "ref": "ananya" } }

{ "id": "evt_124", "type": "order.delivered", "order": { "id": "FY100231", "at": "2026-12-22T15:00:00+05:30" } }
{ "id": "evt_125", "type": "order.returned",  "order": { "id": "FY100231", "at": "2026-12-25T11:00:00+05:30" } }
```

**WhatsApp.** The Meta Cloud API sends approved templates. Create each template in Meta Business Manager (category: Authentication for `otp.whatsapp`, Utility for the rest) using the name and parameter order shown in Admin → Templates. Another provider (Gupshup, Interakt, AiSensy) needs one adapter in `src/server/messaging.ts`.

**Email.** Any SMTP service (SES, Postmark, Zoho, Google Workspace) through `EMAIL_SMTP_URL`.

**Google Calendar and Meet.** Confirming a video call creates a calendar event with a Meet link and invites the customer and the expert. Two ways to connect:

1. **Connected account (recommended).** In Google Cloud, enable the Google Calendar API, set up the OAuth consent screen (add the `calendar.events` scope; publish it, or add the hosting account as a test user), and create an OAuth client of type *Web application* with the redirect URI `<APP_URL>/api/google/callback` (for example `https://fuyl-expert.vercel.app/api/google/callback`). Set `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET`, then a super admin clicks **Connect Google account** in Admin → Settings and signs in with the account that should host the calls (a shared one such as admin@fuyl.in). The refresh token is stored encrypted with `PII_ENCRYPTION_KEY`; **Disconnect** revokes it. While the consent screen is in *Testing*, Google expires the connection after 7 days.
2. **Service account (Google Workspace).** Give a service account domain-wide delegation for the `https://www.googleapis.com/auth/calendar` scope and set `GOOGLE_SERVICE_ACCOUNT_KEY` and `GOOGLE_CALENDAR_SUBJECT`. It takes precedence over a connected account.

**Open Meet rooms.** So the customer and the expert can each join without waiting to be let in, the portal creates each room through the Google Meet REST API with open access (anyone with the link joins straight away) and puts that link on the invite. Enable the *Google Meet REST API* in the same Google Cloud project and add the `https://www.googleapis.com/auth/meetings.space.created` scope (to the consent screen, or to the service account's domain-wide delegation), then reconnect in Admin → Settings. If Google refuses, the call falls back to Calendar's own Meet link and Settings shows why. A Google Workspace admin policy can block open meetings.

If the calendar call fails, the admin is asked for a link instead.

**Shopify discount codes.** Each expert's code and campaign codes are kept as real Shopify discount codes at their plan's client discount: created on approval, updated when the plan or its percentage changes, turned off on suspension, and deleted when a campaign code is removed. Create a custom app in Shopify admin (Settings → Apps → Develop apps) with the `write_discounts` Admin API scope, install it, and set `SHOPIFY_STORE_DOMAIN` (e.g. `fuyl.myshopify.com`) and `SHOPIFY_ADMIN_TOKEN`. A code that already exists in Shopify is taken over. The expert's admin page shows each code's status and has **Sync codes**; failures are retried by the scheduled job.

**Plan terms.** A commission plan can carry its own terms and conditions. Experts accept them with the agreement at signup; when the text changes, the plan's terms version goes up and every expert on it must accept again on their profile page. Payouts wait until they have.

**Scheduled job.** `GET /api/cron` with `Authorization: Bearer $CRON_SECRET`, every 5 minutes (Vercel Cron on Pro, cron-job.org, crontab, Cloud Scheduler, or `npm run cron` locally). Each run:

- releases unconfirmed holds after the hold time and alerts the team;
- cancels requests whose time passed without a confirmed expert (or an answered new time) and apologises to the visitor with a link to book again;
- sends the day-before reminder (from 9 am IST the day before, skipped if the call was confirmed in the last three hours) and the 1-hour reminder;
- asks the expert to log the outcome 30 minutes after a call (catching up for up to 30 hours);
- retries failed messages and Shopify code syncs.

### Security

- **OTP:** 6 digits, stored as an HMAC, valid 10 minutes, 5 wrong tries, 30 seconds between resends, at most 5 codes per number and 20 per IP an hour. Admin codes go only to numbers on the team list, and the screen never says whether a number is on it.
- **Sessions:** random token in an `httpOnly` cookie (Secure over HTTPS); only its SHA-256 is stored. Experts: `SameSite=Lax`, 30 days. Admins: separate cookie, `SameSite=Strict`, 12 hours. Every page, action and download checks the session and role in the database; `src/proxy.ts` only turns away requests without a cookie and stops the admin panel being framed.
- **Files:** in Cloudinary when `CLOUDINARY_URL` is set, otherwise MongoDB GridFS; never public either way. Cloudinary assets are uploaded as type `authenticated` with random ids (no names or document types), and the app fetches them with signed links that expire in a minute, then serves them through its own session-checked routes. Type is checked from the file's bytes. Experts download only their own; admin downloads are logged. Files uploaded before Cloudinary was set up keep working from GridFS; `npm run files:migrate -- --apply` moves them across.
- **PAN and bank account:** encrypted at rest; only the last four characters are shown. Full account numbers are decrypted only into the bank CSV, which only super admins can download, and each download is logged.
- **Webhooks and cron:** HMAC signatures compared in constant time; the cron token is required in production.
- **Audit log:** signup, login, uploads, agreement acceptance, approvals, status changes, consultations, attribution changes, payouts, plans, templates, settings and team changes.

### Layout

```
src/lib/                    pure, tested domain code: slots, commission, attribution, TDS, templates, reports, signup checklist
src/server/models.ts        Mongoose models (string ids like "exp_…"); types are declared by hand
src/server/session.ts       expert sessions; admin-session.ts for admins
src/server/queries.ts       expert portal read models; admin-queries.ts for the admin panel
src/server/actions.ts       portal and booking actions; signup-, content-, visitor-, admin-actions.ts
src/server/consultations.ts assign, confirm, new time, cancel, outcome follow-up
src/server/orders.ts        order ingestion and attribution; webhooks/ for Shopify and signature checks
src/server/payouts.ts       batches, TDS, UTRs, statements
src/server/messaging.ts     WhatsApp and email with templates; calendar.ts; cron.ts
scripts/                    dev-db, seed, admin:create, cron, sample data, agreement v1.0 text
```

## Known gaps and decisions to confirm

- **Production needs the providers connected** before launch: WhatsApp (also sends login codes), SMTP and, ideally, Google Calendar. The WhatsApp partner is an open decision; Meta Cloud API is built in.
- **Payouts are paid by hand** from the bank CSV with UTRs recorded in the panel. A payouts API (RazorpayX, Cashfree) can replace the manual step later. GST invoices for GST-registered experts aren't generated.
- **The agreement text** (`scripts/lib/agreement.ts`, v1.0) is a draft for legal review.
- **Doctors** sign up with a note instead of a commission card; terms are set by hand (NMC rules, open decision).
- **Rate limits are kept in memory**, so they reset on restart and aren't shared between server instances. Move them to MongoDB or Redis before running more than one instance.
- **TDS** defaults to 2% (section 194H) after ₹20,000 a financial year, with catch-up. Confirm rate, threshold and the commission base (net of discount, GST and shipping) with the CA; both are in Settings.
- **The content kit** on `/content` and the public expert page (spec phase 3) aren't built. Experts can't yet accept or decline a lead from WhatsApp; FUYL assigns and confirms in the queue.
- **Slot counts differ from the design.** The design's weekly counts ignore the 10-minute gap; the app counts real slots, matching the design's own slot board.
- **FUYL-lead commission** follows the plan (8% → ₹108). The desktop design shows ₹135; the mobile design ₹108.

## Roadmap

1. ~~Milestone 1: screens, slot engine, commission maths.~~
2. ~~Milestone 2: MongoDB, OTP login and sessions, five-step signup, editable profile.~~
3. ~~Milestone 3: admin panel.~~
4. ~~Milestone 4: store webhooks, WhatsApp, email and verification, Google Calendar and Meet, payouts with TDS and statements, scheduled job.~~
5. Next: connect the chosen providers, payouts API, GST invoices, content kit, public expert pages.
