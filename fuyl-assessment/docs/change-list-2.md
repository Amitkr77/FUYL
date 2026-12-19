# Change list 2, 19 Dec 2026

Changes to the standard assessment after the first live reports. Each item names where it lives in the code. Rules version 2, prompt version 2; every report stores both, so older reports can be told apart.

## 1. Report writer, checker and admin (the three exact fixes)

| Task | Where in the code | What changed |
|---|---|---|
| Prompt builder | `src/std/prompt.ts` | FACTS line now reads: "Never add a supplement, ingredient, condition, dose or percentage that is not in INPUT. Other numbers, such as hours or minutes in a habit, are fine." WORDING gains three lines just above the banned list: "Never use these words in any form: boost, booster, boosting, cure, treat, prevent, detox, guaranteed, proven." / "Never write percentages or statistics." / "If a word you want is on the banned list, use the 'say instead' wording: supports, helps maintain, commonly used for." |
| Banned list check | `src/std/prompt.ts` (`systemPrompt`, `bannedList`) | Confirmed: `{{BANNED_LIST}}` is replaced on every call with the workbook's full list (Safety and wording tab). A real prompt built from a live report was logged and checked: no placeholders left, all 16 phrase rows present. A unit test now checks this on every build. |
| Checker | `src/std/report.ts` (`checkOutput`, `doseOrPercent`, `scoreMismatch`) | Removed the "number must appear in the input" rule. Rule 2 now fails a dose (a number followed by mg, mcg, µg, IU, g or grams) or a percentage (a number followed by % or "percent") anywhere in the report. Rule 6 fails only when a Wellness Score, pillar score or BMI is given with a number that differs from the calculated value. All other numbers ("7–8 hours", "1–2 litres") are allowed. A failure replaces only that field with its template. |
| Failure log | `src/std/report.ts` (`Failure`), `src/std/writer.ts` | Every replaced field records the rule, the field, the exact word or number that failed (`match`, e.g. "cures", "20%", "300 mg", "BMI of 23"), the text replaced and the model. Each failure is also written to the server log. |
| Admin, Report quality | `src/std/admin.ts`, `src/app/admin/(panel)/standard/page.tsx` | Panel 5 now shows a table of failed fields, newest first: rule, field, the exact word or number it failed on, the text replaced, the model and the time. |

Re-test (all passing): T02 keeps "7–8 hours" and "1–2 litres"; T03 passes clean; T26 still catches "cures" in a habit line, replaces only that field, and logs `match: "cures"`. Tests: `tests/std/change-list-2.test.ts`. Live runs with the AI: T02 kept every everyday number ("2–3 servings", "6–7 hours"); its one replaced field was a real catch (Chamomile tea offered as a FUYL ingredient). T03 passed clean.

## 2. Other changes in this round

| Change | Where |
|---|---|
| Section 4 "For both concerns" merges by supplement name. When the evidence differs by concern, both levels show on the one line, e.g. "Isabgol: Strong for constipation, Moderate for irregular bowel timing." Nothing repeats under the single concerns. | `src/std/facts.ts` (`byConcern`, `evidenceLabel`), `src/std/report.ts`, `src/components/std/StdReport.tsx`, `src/std/pdf/StdReportPdf.tsx` |
| Healthy ageing option renamed from "Long-term cell protection (antioxidants)" to "Long-term cell protection". | `src/std/rules/workbook.json` (AGE-04) |
| Contact page: fixed +91 before the number, which must be a valid 10-digit Indian mobile; first box ticked by default and marked "(required)", second marked "(optional)"; "See my report" looks inactive while the first box is unticked, and a tap shows "Please tick the first box to get your report."; shorter privacy notice (consent records now store notice version `std-notice-v2`). | `src/components/std/StdQuiz.tsx`, `src/std/rules/copy.ts` |

## 3. Document changes (for the client's copies)

### Workbook, "Safety and wording" tab
Done in `FUYL Priority Areas and Concerns v1.1.xlsx` (saved next to v1; v1 is unchanged) and in `workbook.json`:
- Checker rule 2 now reads: "No dose (a number followed by mg, mcg, µg, IU, g or grams) and no percentage (a number followed by % or 'percent') anywhere in the report. All other numbers are allowed."
- Checker rule 6: no change.
- Banned words table: new row "Percentages or statistics (e.g. 'lowers by 20%', '70% of Indians')" · Why: Unsupported claim · Say instead: (remove).
- Concerns tab, AGE-04: "Long-term cell protection".

### Prompt doc (Report Generator Prompt and Output Format v1)
- System prompt, FACTS: replace "Never add a supplement, ingredient, condition, dose, amount or number that is not in INPUT." with "Never add a supplement, ingredient, condition, dose or percentage that is not in INPUT. Other numbers, such as hours or minutes in a habit, are fine."
- System prompt, WORDING: add above the banned list: "Never use these words in any form: boost, booster, boosting, cure, treat, prevent, detox, guaranteed, proven." and "Never write percentages or statistics." (The build also adds the 'say instead' line from the brief: "If a word you want is on the banned list, use the 'say instead' wording: supports, helps maintain, commonly used for.")
- Checker and fallback, step 4: every failure log records the rule, the field, the exact word or number that failed, and the model.
- Developer note: confirm `{{BANNED_LIST}}` is replaced with the workbook's list on every call, by logging one real prompt. (Done; see section 1.)

### Admin doc (Admin Dashboard and B2B View v1)
- Panel 5, "Report quality": also shows the exact word or number that failed, and the model, for each failed field.

### Developer brief (Handoff Brief)
Add this file's section 1 as "Change list 2, 19 Dec 2026", followed by the re-test of T02, T03 and T26.
