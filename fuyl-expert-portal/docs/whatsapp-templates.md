# WhatsApp templates for Meta

Create each template in WhatsApp Manager → Message templates. Use the **name** exactly as shown and language **English** (code `en`, not English (US)). Paste the body as it is: the `{{1}}`, `{{2}}` numbers must stay in this order, because the app fills them in that order. Meta asks for a sample of each variable; use the samples listed.

The same texts are the app's defaults in `src/server/template-defaults.ts` (shown under Admin → Templates). If you change one in Meta, change it there too, keeping the variables in the same order.

## fuyl_otp

- **Category:** Authentication
- **Used for:** sign-in codes, agreement acceptance and booking confirmation
- **Setup:** Meta writes the wording. Choose **Copy code** as the button, tick **Add security recommendation**, and set the code to expire in **10 minutes**.
- **Sample:** `482913`

## fuyl_consult_received

- **Category:** Utility
- **Used for:** Visitor: request received, pending confirmation

```
Hi {{1}}, we've received your request for a free FUYL consultation on {{2}} at {{3}} IST. We'll confirm your expert within {{4}}.

Team FUYL
```

| Variable | Means | Sample |
|---|---|---|
| {{1}} | name | Divya |
| {{2}} | date | Monday, 22 December |
| {{3}} | time | 6:20 pm |
| {{4}} | confirmWithin | 4 working hours |

## fuyl_consult_confirmed

- **Category:** Utility
- **Used for:** Visitor: consultation confirmed with expert and link

```
Hi {{1}}, your free FUYL consultation with {{2}} is confirmed for {{3}} at {{4}} IST.

How to join: {{5}}

See you then. Team FUYL
```

| Variable | Means | Sample |
|---|---|---|
| {{1}} | name | Divya |
| {{2}} | expertName | Ananya Rao |
| {{3}} | date | Monday, 22 December |
| {{4}} | time | 6:20 pm |
| {{5}} | meetLink | https://meet.google.com/abc-defg-hij |

## fuyl_consult_new_time

- **Category:** Utility
- **Used for:** Visitor: FUYL proposes a new time, with accept link

```
Hi {{1}}, your expert can't make {{2}}. Could you do {{3}} at {{4}} IST instead?

Accept or decline the new time here: {{5}}

Team FUYL
```

| Variable | Means | Sample |
|---|---|---|
| {{1}} | name | Divya |
| {{2}} | oldTime | 6:20 pm on Monday, 22 December |
| {{3}} | date | Monday, 22 December |
| {{4}} | time | 6:20 pm |
| {{5}} | acceptLink | https://fuyl-expert.vercel.app/booking/abc123 |

## fuyl_consult_reminder_day

- **Category:** Utility
- **Used for:** Visitor: reminder 24 hours before

```
Hi {{1}}, a reminder that your free FUYL consultation with {{2}} is tomorrow, {{3}}, at {{4}} IST.

How to join: {{5}}

Team FUYL
```

| Variable | Means | Sample |
|---|---|---|
| {{1}} | name | Divya |
| {{2}} | expertName | Ananya Rao |
| {{3}} | date | Monday, 22 December |
| {{4}} | time | 6:20 pm |
| {{5}} | meetLink | https://meet.google.com/abc-defg-hij |

## fuyl_consult_reminder_hour

- **Category:** Utility
- **Used for:** Visitor: reminder 1 hour before

```
Hi {{1}}, your free FUYL consultation with {{2}} starts at {{3}} IST, in about an hour.

How to join: {{4}}

Team FUYL
```

| Variable | Means | Sample |
|---|---|---|
| {{1}} | name | Divya |
| {{2}} | expertName | Ananya Rao |
| {{3}} | time | 6:20 pm |
| {{4}} | meetLink | https://meet.google.com/abc-defg-hij |

## fuyl_consult_cancelled

- **Category:** Utility
- **Used for:** Visitor: consultation cancelled

```
Hi {{1}}, sorry, we couldn't arrange your free FUYL consultation on {{2}} at {{3}} IST.

Reason: {{4}}

You can book another time here: {{5}}

Team FUYL
```

| Variable | Means | Sample |
|---|---|---|
| {{1}} | name | Divya |
| {{2}} | date | Monday, 22 December |
| {{3}} | time | 6:20 pm |
| {{4}} | reason | No expert is free at that time. |
| {{5}} | bookLink | https://fuyl-expert.vercel.app/book |

## fuyl_consult_feedback

- **Category:** Marketing (Meta will treat it as marketing because it offers a discount)
- **Used for:** Visitor: after the consultation, feedback and the expert's code and link

```
Thanks for speaking with {{1}} today, {{2}}!

Tell us how your consultation went: {{3}}

Your expert's code {{4}} gives you {{5}}% off FUYL Complete+: {{6}}

Team FUYL
```

| Variable | Means | Sample |
|---|---|---|
| {{1}} | expertName | Ananya Rao |
| {{2}} | name | Divya |
| {{3}} | feedbackLink | https://fuyl-expert.vercel.app/feedback/req-12 |
| {{4}} | code | ANANYA10 |
| {{5}} | discount | 10 |
| {{6}} | link | https://fuyl-expert.vercel.app/go/exp-ananya |

## fuyl_expert_consult_confirmed

- **Category:** Utility
- **Used for:** Expert: consultation confirmed

```
Hi {{1}}, a free consultation is confirmed for you.

Client: {{2}}
Goals: {{3}}
Language: {{4}}
When: {{5}} at {{6}} IST
How to join: {{7}}

After the call, log the outcome in your FUYL portal.

Team FUYL
```

| Variable | Means | Sample |
|---|---|---|
| {{1}} | name | Divya |
| {{2}} | visitorName | Divya L. |
| {{3}} | goals | Energy, Gut health |
| {{4}} | language | Hindi |
| {{5}} | date | Monday, 22 December |
| {{6}} | time | 6:20 pm |
| {{7}} | meetLink | https://meet.google.com/abc-defg-hij |

## fuyl_expert_reminder_day

- **Category:** Utility
- **Used for:** Expert: reminder 24 hours before

```
Hi {{1}}, a reminder that tomorrow at {{2}} IST you have a free consultation with {{3}}.

How to join: {{4}}

Team FUYL
```

| Variable | Means | Sample |
|---|---|---|
| {{1}} | name | Divya |
| {{2}} | time | 6:20 pm |
| {{3}} | visitorName | Divya L. |
| {{4}} | meetLink | https://meet.google.com/abc-defg-hij |

## fuyl_expert_reminder_hour

- **Category:** Utility
- **Used for:** Expert: reminder 1 hour before

```
Hi {{1}}, your free consultation with {{2}} starts at {{3}} IST, in about an hour.

How to join: {{4}}

Team FUYL
```

| Variable | Means | Sample |
|---|---|---|
| {{1}} | name | Divya |
| {{2}} | visitorName | Divya L. |
| {{3}} | time | 6:20 pm |
| {{4}} | meetLink | https://meet.google.com/abc-defg-hij |

## fuyl_expert_consult_cancelled

- **Category:** Utility
- **Used for:** Expert: consultation cancelled or moved to another expert

```
Hi {{1}}, the free consultation with {{2}} on {{3}} at {{4}} IST is no longer on your schedule.

Reason: {{5}}

Team FUYL
```

| Variable | Means | Sample |
|---|---|---|
| {{1}} | name | Divya |
| {{2}} | visitorName | Divya L. |
| {{3}} | date | Monday, 22 December |
| {{4}} | time | 6:20 pm |
| {{5}} | reason | No expert is free at that time. |

## fuyl_expert_log_outcome

- **Category:** Utility
- **Used for:** Expert: prompt to log the outcome after a call

```
Hi {{1}}, how did your call with {{2}} go? Mark it as completed or no-show, and recommend FUYL if it suits them: {{3}}

Team FUYL
```

| Variable | Means | Sample |
|---|---|---|
| {{1}} | name | Divya |
| {{2}} | visitorName | Divya L. |
| {{3}} | portalLink | https://fuyl-expert.vercel.app/consultations |

## fuyl_expert_welcome

- **Category:** Utility
- **Used for:** Expert: approved, with code and link

```
Welcome to FUYL Experts, {{1}}! Your application is approved.

Your discount code: {{2}}
Your share link: {{3}}

Sign in to your portal to get started: {{4}}

Team FUYL
```

| Variable | Means | Sample |
|---|---|---|
| {{1}} | name | Divya |
| {{2}} | code | ANANYA10 |
| {{3}} | link | https://fuyl-expert.vercel.app/go/exp-ananya |
| {{4}} | portalLink | https://fuyl-expert.vercel.app/consultations |

## fuyl_expert_changes

- **Category:** Utility
- **Used for:** Expert: FUYL asks for changes to the application

```
Hi {{1}}, FUYL reviewed your expert profile and needs a change before approval.

What to change: {{2}}

Update your profile here: {{3}}

Team FUYL
```

| Variable | Means | Sample |
|---|---|---|
| {{1}} | name | Divya |
| {{2}} | note | Please upload a clearer photo of your degree. |
| {{3}} | portalLink | https://fuyl-expert.vercel.app/consultations |

## fuyl_expert_payout

- **Category:** Utility
- **Used for:** Expert: payout sent, with statement

```
Hi {{1}}, FUYL has paid you ₹{{2}} for {{3}}.

Commission: ₹{{4}}
TDS deducted: ₹{{5}}
Bank reference: {{6}}

Your statement: {{7}}

Team FUYL
```

| Variable | Means | Sample |
|---|---|---|
| {{1}} | name | Divya |
| {{2}} | net | 5,821 |
| {{3}} | period | November 2026 |
| {{4}} | gross | 5,940 |
| {{5}} | tds | 119 |
| {{6}} | utr | UTR123456789 |
| {{7}} | statementLink | https://fuyl-expert.vercel.app/earnings/statements/pay-1 |

## fuyl_recommendation

- **Category:** Marketing (Meta will treat it as marketing because it offers a discount)
- **Used for:** Client: an expert recommends FUYL (code applied)

```
Hi {{1}}, {{2}} recommends {{3}} for you.

Their note: {{4}}

Order with {{5}}% off. Code {{6}} is already applied: {{7}}

Your expert is a paid FUYL partner.
```

| Variable | Means | Sample |
|---|---|---|
| {{1}} | clientName | Rahul |
| {{2}} | expertName | Ananya Rao |
| {{3}} | product | FUYL Complete+ |
| {{4}} | note | Please upload a clearer photo of your degree. |
| {{5}} | discount | 10 |
| {{6}} | code | ANANYA10 |
| {{7}} | link | https://fuyl-expert.vercel.app/go/exp-ananya |

## fuyl_admin_new_request

- **Category:** Utility
- **Used for:** Admin: new consultation request

```
New free consultation request.

Visitor: {{1}}
When: {{2}} at {{3}} IST
Goals: {{4}}
Language: {{5}}

Please confirm by {{6}} in the queue: {{7}}

FUYL Experts
```

| Variable | Means | Sample |
|---|---|---|
| {{1}} | visitorName | Divya L. |
| {{2}} | date | Monday, 22 December |
| {{3}} | time | 6:20 pm |
| {{4}} | goals | Energy, Gut health |
| {{5}} | language | Hindi |
| {{6}} | holdUntil | 10:20 pm, Monday, 22 December |
| {{7}} | queueLink | https://fuyl-expert.vercel.app/admin/queue |

## fuyl_admin_hold_expired

- **Category:** Utility
- **Used for:** Admin: hold time passed with no action; slot released

```
The hold time has passed for {{1}}'s request on {{2}} at {{3}} IST, and the slot is released.

Please confirm, offer a new time or cancel it: {{4}}

FUYL Experts
```

| Variable | Means | Sample |
|---|---|---|
| {{1}} | visitorName | Divya L. |
| {{2}} | date | Monday, 22 December |
| {{3}} | time | 6:20 pm |
| {{4}} | queueLink | https://fuyl-expert.vercel.app/admin/queue |

## fuyl_admin_support_urgent

- **Category:** Utility
- **Used for:** Admin: urgent help request (joining problem around call time)

```
Urgent help request {{1}}: {{2}}

Customer: {{3}}, {{4}}
Consultation: {{5}}

Open it in the admin panel: {{6}}

FUYL Experts
```

| Variable | Means | Sample |
|---|---|---|
| {{1}} | ref | FUYL-M2J644 |
| {{2}} | category | The expert didn't join |
| {{3}} | name | Divya |
| {{4}} | phone | +91 98765 43210 |
| {{5}} | booking | Divya L. with Ananya Rao, Monday 22 December 6:20 pm |
| {{6}} | link | https://fuyl-expert.vercel.app/go/exp-ananya |
