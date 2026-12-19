import "server-only";
import { z } from "zod";
import type { Profession } from "@/lib/domain/types";
import { YEARS } from "@/lib/signup";

const PROFESSIONS = ["nutritionist", "dietitian", "doctor", "gym_trainer", "yoga_instructor", "life_coach"] as const;

export const PROFILE_FIELDS = ["profession", "fullName", "email", "city", "qualification", "registrationNumber", "yearsOfPractice", "practiceName", "specialisations", "languages", "shortBio", "instagram", "website", "consultationsOptIn"];

const list = (max: number) =>
  z
    .string()
    .optional()
    .transform((s) => (s ?? "").split("|").map((x) => x.trim()).filter(Boolean))
    .pipe(z.array(z.string().max(40)).max(max));

export const profileSchema = z.object({
  profession: z.enum(PROFESSIONS),
  fullName: z.string().trim().min(2, "Enter your full name").max(80),
  email: z.union([z.literal(""), z.email("Enter a valid email")]),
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
  consultationsOptIn: z.string().optional().transform((v) => v === "on"),
});

export const CONSULTING: Profession[] = ["nutritionist", "dietitian", "doctor"];
