/**
 * Fixed, user-facing text that code inserts into the report (never the LLM).
 *
 * The workbook's "Doctor / safety flag" column is written as notes for the
 * team ("Doctor if more than twice a week"); these are the lines a reader sees.
 * DRAFT wording: to be approved once by a doctor or nutritionist with the
 * medication list (spec, Safety rules).
 */

/** "Worth checking:" line under a concern in section 3 (Concerns tab, column F). */
export const FLAG_LINES: Record<string, string> = {
  "GUT-04": "see a doctor if this lasts over 2 weeks or you notice blood.",
  "GUT-05": "see a doctor if acidity happens more than twice a week.",
  "ENE-03": "a blood test for Hb, ferritin, B12, vitamin D and thyroid.",
  "STR-03": "talk to a professional if low mood lasts 2 weeks or more.",
  "SKN-01": "see a doctor if hair fall is sudden or patchy.",
  "SKN-04": "see a dermatologist if breakouts are severe or painful.",
  "NUT-03": "a vitamin D test, as you get very little sun.",
  "HRT-01": "if you take cholesterol medication, check with your doctor first.",
  "HRT-02": "if you take blood pressure medication, check with your doctor first.",
  "HRT-03": "regular heart check-ups are a good idea.",
  "BNJ-04": "see a doctor if the knee swells or the pain started after an injury.",
  "MEN-01": "see a doctor if low energy lasts for weeks.",
  "MEN-04": "see a doctor for any urinary or prostate symptoms.",
  "WOM-03": "see a doctor if bleeding is very heavy.",
  "BSG-03": "regular blood sugar checks are a good idea.",
  "BSG-04":
    "keep up your doctor follow-ups. If you take diabetes medication, check with your doctor first, as fenugreek can add to its effect.",
};

/** Doctor note for the four doctor-first concerns (R15): shown in section 3 only. */
export const DOCTOR_FIRST_NOTES: Record<string, string> = {
  "SLP-05": "Loud snoring or gasping in your sleep is worth checking with a doctor, as it can be a sign of sleep apnoea.",
  "LIV-03": "With a diagnosed liver condition, please follow your doctor's plan and check with them before any supplement.",
  "WOM-02": "Irregular periods and PCOS need a doctor's evaluation. Please see a gynaecologist before starting any supplement.",
  "WOM-06": "When planning a pregnancy, please see your doctor before starting any supplement.",
};

/** R14: "Want to lose weight" with a BMI under 18.5. */
export const LOW_BMI_WEIGHT_NOTE =
  "Your BMI is already below the healthy range, so we have left out weight-loss tips. A doctor or dietitian can help you decide what is right for you.";

/** One line in the PDF footer of section 3 (design). */
export const START_SMALL = "Start small: one habit at a time works better than all at once.";

/** PDF last page (design). */
export const RETAKE_LINE = "Retake your assessment in 6–8 weeks at myfuel.fuyl.in";

/** Section 5 count line (spec). */
export const countLine = (n: number) => `One sachet of FUYL Complete+ brings together ${n} ingredients linked to your priority areas.`;

/** Short notice above the contact ticks (Data, Consent and Delivery v1). DRAFT: for the lawyer's review. */
export const CONTACT_NOTICE_VERSION = "std-notice-v1";
export const CONTACT_NOTICE =
  "We collect your contact details and your answers to create your report and send it to you. With your OK, we also send health tips and offers. Without that OK, we keep your answers and report for 12 months, then delete them. You can withdraw or ask us to delete your data at any time.";
export const TICK_REPORT = "Create my report and send it to my WhatsApp and email.";
export const TICK_MARKETING = "Send me health tips and offers from FUYL.";
export const EMPLOYER_NOTE = "Your employer sees only group totals, never your answers or report.";

/**
 * Share card line by band (design: "Room to grow, and a plan to get there." for
 * Needs attention). The card shows the score only: no name, BMI, medication or concerns. DRAFT for the other bands.
 */
export const SHARE_LINE: Record<"Strong" | "Good" | "Needs attention" | "Priority", string> = {
  Strong: "Strong foundations, and a plan to keep them.",
  Good: "A good base, and a plan to build on it.",
  "Needs attention": "Room to grow, and a plan to get there.",
  Priority: "A clear starting point, and a plan to move up.",
};
