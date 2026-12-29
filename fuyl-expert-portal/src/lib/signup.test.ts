import { describe, expect, it } from "vitest";
import { toE164, maskPhone } from "./phone";
import { missing, planTermsPending, requiredDocs } from "./signup";

const expert = {
  fullName: "Ananya Rao",
  photoAt: "2026-12-01T00:00:00.000Z",
  dateOfBirth: "1990-04-12",
  gender: "female" as const,
  email: "a@example.com",
  emailVerifiedAt: "2026-12-01T00:00:00.000Z",
  city: "Kochi",
  qualification: "M.Sc. Clinical Nutrition",
  shortBio: "Clinical dietitian.",
  languages: ["English"],
  profession: "dietitian" as const,
  registrationNumber: "",
  agreementVersion: "v1.0",
};

describe("requiredDocs", () => {
  it("asks doctors for registration proof", () => {
    expect(requiredDocs("doctor")).toEqual(["registration", "pan", "aadhaar"]);
    expect(requiredDocs("dietitian")).toEqual(["pan", "aadhaar"]);
  });
  it("no longer asks for a cancelled cheque, whatever the payout method", () => {
    expect(requiredDocs("yoga_instructor")).not.toContain("cheque");
  });
});

describe("missing", () => {
  const docs = [{ type: "degree" as const }, { type: "pan" as const }];
  it("is complete when every step is done", () => {
    expect(missing({ expert, documents: [...docs, { type: "aadhaar" as const }], payoutMethod: "upi", agreementVersion: "v1.0" }).complete).toBe(true);
  });
  it("lists what each step still needs", () => {
    const m = missing({ expert: { ...expert, email: "", agreementVersion: "v0.9" }, documents: docs, payoutMethod: "bank", agreementVersion: "v1.0" });
    expect(m.profile).toEqual(["email"]);
    expect(m.documents).toEqual(["aadhaar card"]);
    expect(m.agreement).toHaveLength(1);
    expect(m.complete).toBe(false);
  });
  it("doesn't need payout details to be complete", () => {
    const m = missing({ expert, documents: [...docs, { type: "aadhaar" as const }], agreementVersion: "v1.0" });
    expect(m.payout).toEqual(["payout details"]);
    expect(m.complete).toBe(true);
  });
  it("asks new applicants about their practice before the agreement", () => {
    const m = missing({ expert: { ...expert, offerFlow: true }, documents: docs, payoutMethod: "upi", agreementVersion: "v1.0" });
    expect(m.agreement).toEqual(["answer About your practice"]);
    expect(m.complete).toBe(false);
  });

  it("needs a profile photo", () => {
    const m = missing({ expert: { ...expert, photoAt: undefined }, documents: docs, payoutMethod: "upi", agreementVersion: "v1.0" });
    expect(m.profile).toEqual(["profile photo"]);
  });
  it("needs the email confirmed", () => {
    const m = missing({ expert: { ...expert, emailVerifiedAt: undefined }, documents: docs, payoutMethod: "upi", agreementVersion: "v1.0" });
    expect(m.profile).toEqual(["confirm your email (use the link we sent)"]);
  });
  it("needs date of birth and gender", () => {
    const m = missing({ expert: { ...expert, dateOfBirth: undefined, gender: undefined }, documents: docs, payoutMethod: "upi", agreementVersion: "v1.0" });
    expect(m.profile).toEqual(["date of birth", "gender"]);
  });
  it("asks an Other expert to name their profession", () => {
    const m = missing({ expert: { ...expert, profession: "other" }, documents: docs, payoutMethod: "upi", agreementVersion: "v1.0" });
    expect(m.profile).toEqual(["your profession"]);
    expect(missing({ expert: { ...expert, profession: "other", professionOther: "Physiotherapist" }, documents: [...docs, { type: "aadhaar" }], payoutMethod: "upi", agreementVersion: "v1.0" }).complete).toBe(true);
  });
  it("needs a registration number from doctors", () => {
    const m = missing({ expert: { ...expert, profession: "doctor" }, documents: [...docs, { type: "registration" }], payoutMethod: "upi", agreementVersion: "v1.0" });
    expect(m.profile).toEqual(["medical council registration number"]);
  });
});

describe("phone", () => {
  it("normalises Indian mobile numbers", () => {
    expect(toE164("98765 00001")).toBe("+919876500001");
    expect(toE164("+91-98765-00001")).toBe("+919876500001");
    expect(toE164("09876500001")).toBe("+919876500001");
    expect(toE164("12345")).toBeNull();
    expect(toE164("5876500001")).toBeNull();
  });
  it("masks all but the edges", () => {
    expect(maskPhone("+919876500001")).toBe("+91 98XXX X0001");
  });
});

describe("planTermsPending", () => {
  const plan = { id: "plan_diet", terms: "Codes may not be posted on coupon sites.", termsVersion: 2 };
  const accepted = (planId: string, termsVersion: number) => ({ planTerms: { planId, termsVersion, acceptedAt: "2026-12-01T00:00:00.000Z" } });
  it("never applies to a plan without terms", () => {
    expect(planTermsPending({}, { ...plan, terms: "  " })).toBe(false);
    expect(planTermsPending({}, null)).toBe(false);
  });
  it("is pending until the current version of this plan's terms is accepted", () => {
    expect(planTermsPending({}, plan)).toBe(true);
    expect(planTermsPending(accepted("plan_diet", 1), plan)).toBe(true);
    expect(planTermsPending(accepted("plan_other", 2), plan)).toBe(true);
    expect(planTermsPending(accepted("plan_diet", 2), plan)).toBe(false);
  });
  it("blocks the agreement step at signup", () => {
    const m = missing({ expert, documents: [{ type: "degree" }, { type: "pan" }], payoutMethod: "upi", agreementVersion: "v1.0", plan });
    expect(m.agreement).toEqual(["accept your plan terms"]);
    expect(m.complete).toBe(false);
  });
});
