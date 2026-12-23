import "server-only";
import { z } from "zod";
import type { Profession } from "@/lib/domain/types";
import { YEARS } from "@/lib/signup";

const PROFESSIONS = ["nutritionist", "dietitian", "doctor", "gym_trainer", "yoga_instructor", "life_coach", "other"] as const;

export const PROFILE_FIELDS = [
  "profession",
  "professionOther",
  "fullName",
  "dateOfBirth",
  "gender",
  "email",
  "city",
  "qualification",
  "registrationNumber",
  "yearsOfPractice",
  "practiceName",
  "specialisations",
  "languages",
  "shortBio",
  "instagram",
  "website",
  "consultationsOptIn",
];

const list = (max: number) =>
  z
    .string()
    .optional()
    .transform((s) =>
      (s ?? "")
        .split("|")
        .map((x) => x.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.string().max(40)).max(max));

/** Whole years between a YYYY-MM-DD birth date and today. */
function age(iso: string, now = new Date()) {
  const [y, m, d] = iso.split("-").map(Number);
  let a = now.getFullYear() - y;
  if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) a--;
  return a;
}

/** "1990-02-31" and "2000-13-45" match the format but aren't dates. */
function realDate(iso: string) {
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso;
}

const dateOfBirth = z
  .string()
  .trim()
  .refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), "Enter your date of birth")
  .refine((v) => !v || realDate(v), "Enter a real date of birth")
  .refine((v) => !v || age(v) >= 18, "Experts must be at least 18 years old")
  .refine((v) => !v || age(v) <= 100, "Check your date of birth");

export const profileSchema = z
  .object({
    profession: z.enum(PROFESSIONS),
    professionOther: z.string().trim().max(60),
    fullName: z.string().trim().min(2, "Enter your full name").max(80),
    dateOfBirth,
    gender: z.enum(["", "female", "male", "other", "unspecified"]),
    email: z.preprocess((v) => (typeof v === "string" ? v.trim().toLowerCase() : v), z.union([z.literal(""), z.email("Enter a valid email").max(120)])),
    city: z.string().trim().max(60),
    qualification: z.string().trim().max(80),
    registrationNumber: z.string().trim().max(40),
    yearsOfPractice: z.enum(YEARS),
    practiceName: z.string().trim().max(80),
    specialisations: list(12),
    languages: list(10),
    shortBio: z.string().trim().max(300, "Keep the short bio to 300 characters"),
    instagram: z
      .string()
      .trim()
      .max(40)
      .refine((v) => !v || /^@?[A-Za-z0-9._]{1,30}$/.test(v), "Enter an Instagram handle like @name"),
    website: z.union([z.literal(""), z.url("Enter a full link starting with https://").max(200)]),
    consultationsOptIn: z
      .string()
      .optional()
      .transform((v) => v === "on"),
  })
  .refine((v) => v.profession !== "other" || v.professionOther.length >= 2, { message: "Tell us your profession", path: ["professionOther"] })
  .transform((v) => ({ ...v, professionOther: v.profession === "other" ? v.professionOther : "" }));

export const CONSULTING: Profession[] = ["nutritionist", "dietitian", "doctor"];
