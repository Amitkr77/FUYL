/** The claims checklist an admin ticks before approving expert content (spec Module 4). */
export const CLAIMS_CHECKLIST = [
  { id: "no_disease_claims", label: "No disease, cure or treatment claims" },
  { id: "no_outcome_promises", label: "No product-level outcome promises" },
  { id: "disclosure_present", label: "Earnings disclosure present where the expert speaks about FUYL" },
  { id: "claims_approved", label: "Claims match the approved claims list" },
] as const;

export const CONTENT_TAGS = ["Gut health", "Energy", "Immunity", "Skin and hair", "Fitness recovery", "Ingredient explainer", "Morning ritual", "Myth-busting"];
