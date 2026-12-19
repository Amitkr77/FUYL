# New standard assessment (v1): build plan

This plan is based on the materials in `fuyl-standard-assesment/`:
- Frozen Spec v1
- Report Generator Prompt and Output Format v1
- Data, Consent and Delivery v1
- Admin Dashboard and B2B View v1
- The *Priority Areas and Concerns v1* workbook (13 tabs)
- The phone and PDF report designs

## What changes

- **Removed: the old standard (tap-only) assessment.**
  - Removed: the welcome button, the `POST /api/session` start, the "standard" mode, and the link to it from the chat.
- **Kept: the Assisted (chat) assessment.** It still uses the existing KB engine, `/q`, `/summary` and `/result`.
- **Added: a new standard assessment, as a separate module.**
  - Code: `src/std/`.
  - Pages: `/assessment`, `/report/[token]` and `/hr/[token]`.
  - The admin "show standard assessment" toggle now controls the new one. It stays **off** until launch.

## Decisions taken (change any of these if the founders decide otherwise)

| Topic | Spec suggests | v1 build uses | Why |
|---|---|---|---|
| Database | Supabase (Postgres) | **MongoDB Atlas (already live)**, with the same 6 tables as collections | No new infrastructure. The spec says the data model works on any store. |
| LLM | Fast tier first (e.g. Haiku) | **One adapter.** Default is Groq (`openai/gpt-oss-120b`, key already set). Claude Haiku is used when `ANTHROPIC_API_KEY` is set. | Pick the cheapest model that passes the checker on the 28 test profiles. |
| WhatsApp | Interakt / AiSensy / Gupshup | **Adapter in "log" mode** until a partner is chosen and the template is approved | Needs a founder decision and Meta template approval. |
| Email | Brevo / Resend / SES | **Existing SMTP sender** | Already working, with SPF/DKIM. |
| Bot check | Cloudflare Turnstile | **Existing Turnstile** | Already set up. |
| Rules data | Workbook tabs in DB tables with a rules version | **Workbook imported into `src/std/rules/data.ts`** with `RULES_VERSION`; re-import with `scripts/import-workbook.py` | One place to edit (the workbook). Every report stores the rules version that built it. |

## Phases

1. **Remove the old standard.** Keep the chat working.
2. **Rules and engine (code only, no LLM).**
   - Question bank P1–C1 and branching R1–R20.
   - Pillar scoring, plus supplement credit R18.
   - Bands and BMI (Asian cut-offs).
   - Safety rules R1, R6, R7, R8, R14, R15.
   - Fact picking per concern. Merging shared supplements and ingredients ("For both").
   - Compact mode at 5–6 concerns. The section 5 count line.
   - The coverage check (every concern option has a row).
   - Unit tests against the workbook's test profiles. Example: T02 must give Wellness Score 52, BMI 24.1 and a count of 15.
3. **Quiz UI at `/assessment`.**
   - 16–20 one-tap screens, with paired screens (R19).
   - Pillar questions move onto the follow-up screen when they overlap (R12).
   - Answers stay in the browser until the contact form. Before that, only anonymous funnel events are sent.
   - Company code and UTM are captured from the link.
4. **Contact, limit and report build.**
   - Contact screen with notice, tick 1 (required) and tick 2 (optional). Turnstile.
   - Limit of 2 reports per phone or email in 30 days.
   - Records are stored: contacts, consents, assessment.
   - Report build: input package → LLM (prompt v1) → the 8 checker rules → fallback for each failed field (all-fallback on timeout or bad JSON) → stored report.
5. **Report delivery.**
   - Report screen built to the phone design. The score shows instantly and the sections fill in.
   - 4-page PDF built to the PDF design.
   - Instagram share card.
   - Email with the PDF attached; WhatsApp adapter.
   - Shop button with FUYLASSESSMENT10 and UTMs, with click logging.
   - "Delete my data".
6. **Admin and B2B.**
   - The 8 panels: Funnel, Demand, Audience, Scores, Report quality, Delivery, Contacts, Companies.
   - The 5 filters.
   - Export of marketing-consented contacts. Deletion requests with due dates.
   - Company codes, with an HR page (shown at 5 or more people; rows under 3 hidden).
7. **Test set.** A script runs the 28 profiles in fallback mode and LLM mode, and reports checker results.

## Open items for the founders (from the documents)

- Confirm the stack. This build uses MongoDB rather than Supabase.
- Choose the WhatsApp partner and get the template approved.
- Lawyer review of the notice, the ticks and the retention text.
- The grievance contact's email address.
- Nutritionist approval of evidence levels and FUYL mapping. Doctor or nutritionist approval of the medication wording.
- Sources column in the Supplements tab.

## Change lists
- [Change list 2, 19 Dec 2026](change-list-2.md): banned words in the prompt, the dose/percentage/score number rule, failure logging in Report quality, merged shared supplements, contact page and AGE-04 wording.
