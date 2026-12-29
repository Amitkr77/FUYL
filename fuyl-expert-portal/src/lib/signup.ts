import type { CommissionPlan, DocumentType, Expert, ExpertDocument, Profession } from "./domain/types";

export const DOC_LABEL: Record<DocumentType, string> = {
  degree: "Degree or certificate",
  registration: "Registration proof",
  pan: "PAN card",
  aadhaar: "Aadhaar card",
  cheque: "Cancelled cheque",
  other: "Other document",
};

/** Documents an expert can upload at signup, in display order. */
export const UPLOADABLE_DOCS: DocumentType[] = ["degree", "registration", "pan", "aadhaar", "other"];

/** A line under the document name, where it needs explaining. */
export const DOC_HINT: Partial<Record<DocumentType, string>> = {
  aadhaar: "Upload the masked Aadhaar (only the last 4 digits showing). You can download it from the UIDAI website or DigiLocker.",
};

/** Documents each profession must upload. The degree or certificate is optional for everyone. */
export function requiredDocs(profession: Profession): DocumentType[] {
  return profession === "doctor" ? ["registration", "pan", "aadhaar"] : ["pan", "aadhaar"];
}

export const YEARS = ["Less than 1 year", "1 – 3 years", "3 – 5 years", "5 – 10 years", "10+ years"] as const;

/** Does the expert still need to accept this plan's terms? Plans without terms never need it. */
export function planTermsPending(expert: Pick<Expert, "planTerms">, plan: Pick<CommissionPlan, "id" | "terms" | "termsVersion"> | null | undefined): boolean {
  if (!plan?.terms?.trim()) return false;
  const t = expert.planTerms;
  return !t || t.planId !== plan.id || t.termsVersion < (plan.termsVersion ?? 1);
}

/** The expert accepted with one plan, and the plan they're on now is a different one or a newer version. */
export function planChangedSinceAccepted(expert: Pick<Expert, "acceptedPlan">, plan: { id: string; version?: number } | null | undefined): boolean {
  const a = expert.acceptedPlan;
  if (!a || !plan) return false;
  return a.id !== plan.id || a.version !== (plan.version ?? 1);
}

export interface SignupState {
  /** The plan the expert is on, or the standard one; its terms are accepted with the agreement. */
  plan?: (Pick<CommissionPlan, "id" | "terms" | "termsVersion"> & { version?: number }) | null;
  expert: Pick<Expert, "planTerms" | "fullName" | "photoAt" | "dateOfBirth" | "gender" | "professionOther" | "city" | "qualification" | "shortBio" | "languages" | "profession" | "registrationNumber" | "email" | "emailVerifiedAt" | "agreementVersion" | "acceptedPlan" | "offerFlow" | "practice">;
  documents: Pick<ExpertDocument, "type">[];
  payoutMethod?: "upi" | "bank";
  agreementVersion: string;
}

/** What's still missing before the profile can go to FUYL review, per step. */
export function missing(s: SignupState) {
  const e = s.expert;
  const profile: string[] = [];
  if (!e.fullName) profile.push("full name");
  if (!e.photoAt) profile.push("profile photo");
  if (e.profession === "other" && !e.professionOther) profile.push("your profession");
  if (!e.dateOfBirth) profile.push("date of birth");
  if (!e.gender) profile.push("gender");
  if (!e.email) profile.push("email");
  else if (!e.emailVerifiedAt) profile.push("confirm your email (use the link we sent)");
  if (!e.city) profile.push("city");
  if (!e.qualification) profile.push("qualification");
  if (!e.languages?.length) profile.push("languages");
  if (!e.shortBio) profile.push("short bio");
  if (e.profession === "doctor" && !e.registrationNumber) profile.push("medical council registration number");

  const have = new Set(s.documents.map((d) => d.type));
  const documents = requiredDocs(e.profession).filter((t) => !have.has(t)).map((t) => DOC_LABEL[t].toLowerCase());
  const agreement =
    e.offerFlow && !e.practice
      ? ["answer About your practice"]
      : e.agreementVersion !== s.agreementVersion
      ? ["accept the current agreement"]
      : planTermsPending(e, s.plan)
        ? ["accept your plan terms"]
        : planChangedSinceAccepted(e, s.plan)
          ? ["accept again: your commission changed since you accepted"]
          : [];
  const payout = s.payoutMethod ? [] : ["payout details"];
  return { profile, documents, agreement, payout, complete: !profile.length && !documents.length && !agreement.length && !payout.length };
}
