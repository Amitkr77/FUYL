"use client";

import { ChevronDown, Dumbbell, HeartPulse, MessageSquareText, PersonStanding, Soup, Sparkles, Stethoscope, type LucideIcon } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useSafeTransition } from "@/components/use-action";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { Expert, ExpertGender, Profession } from "@/lib/domain/types";
import { formatPhone, GENDER_LABEL, PROFESSION_LABEL } from "@/lib/format";
import { YEARS } from "@/lib/signup";
import { cn } from "@/lib/utils";
import type { ActionResult } from "@/server/actions";
import { saveProfile } from "@/server/signup-actions";
import { PhotoField } from "./photo-field";

interface ProfessionInfo {
  icon: LucideIcon;
  blurb: string;
  verify: string;
  consults: string;
  qualifications: string[];
  regLabel: string;
  regHint: string;
  regPlaceholder: string;
  practiceLabel: string;
  specialisations: string[];
}

const NUTRITION_SPECS = ["Diabetes care", "Sports nutrition", "Weight management", "Gut health", "PCOS", "Pregnancy and postpartum", "Healthy ageing"];

export const PROFESSIONS: Record<Profession, ProfessionInfo> = {
  nutritionist: {
    icon: HeartPulse, blurb: "Nutrition degree or certification", verify: "Degree or certificate", consults: "Yes",
    qualifications: ["B.Sc. Nutrition and Dietetics", "M.Sc. Clinical Nutrition", "M.Sc. Food Science and Nutrition", "Certified nutritionist", "Other"],
    regLabel: "Registration number", regHint: "(if any)", regPlaceholder: "Optional", practiceLabel: "Clinic or practice name", specialisations: NUTRITION_SPECS,
  },
  dietitian: {
    icon: Soup, blurb: "Registered dietitian, clinical or sports", verify: "Degree; IDA number if any", consults: "Yes",
    qualifications: ["B.Sc. Nutrition and Dietetics", "M.Sc. Food Science and Nutrition", "M.Sc. Clinical Nutrition", "PG Diploma in Dietetics", "Other"],
    regLabel: "Registration number", regHint: "(IDA, if registered)", regPlaceholder: "e.g. IDA-XXXXX", practiceLabel: "Clinic, hospital or practice name", specialisations: NUTRITION_SPECS,
  },
  doctor: {
    icon: Stethoscope, blurb: "MBBS, MD, BAMS, BHMS and others", verify: "Medical council registration", consults: "Yes, separate terms",
    qualifications: ["MBBS", "MD", "BAMS", "BHMS", "Other"],
    regLabel: "Medical council registration number", regHint: "", regPlaceholder: "e.g. MCI-XXXXXX", practiceLabel: "Clinic or hospital name",
    specialisations: ["General medicine", "Diabetes care", "Gut health", "Women's health", "Lifestyle medicine", "Healthy ageing"],
  },
  gym_trainer: {
    icon: Dumbbell, blurb: "Certified fitness or strength coach", verify: "Certification or gym letter", consults: "No",
    qualifications: ["ACE", "K11", "REPS", "NASM", "Gym letter", "Other"],
    regLabel: "Certificate number", regHint: "(if any)", regPlaceholder: "Optional", practiceLabel: "Gym or studio name",
    specialisations: ["Strength", "Weight loss", "Fitness recovery", "Sports performance", "Mobility"],
  },
  yoga_instructor: {
    icon: PersonStanding, blurb: "YCB, RYT or equivalent certification", verify: "Certification", consults: "No",
    qualifications: ["YCB", "RYT 200", "RYT 500", "Other"],
    regLabel: "Certificate number", regHint: "(if any)", regPlaceholder: "Optional", practiceLabel: "Studio name",
    specialisations: ["Hatha", "Vinyasa", "Prenatal", "Stress and sleep", "Therapeutic yoga"],
  },
  life_coach: {
    icon: MessageSquareText, blurb: "Wellness or life coaching practice", verify: "Certification or portfolio", consults: "No",
    qualifications: ["ICF certified", "Other certification", "Portfolio"],
    regLabel: "Certificate number", regHint: "(if any)", regPlaceholder: "Optional", practiceLabel: "Practice name",
    specialisations: ["Stress and sleep", "Habits", "Mindset", "Work-life balance"],
  },
  other: {
    icon: Sparkles, blurb: "Physiotherapist, counsellor, life coach and others", verify: "Qualification or portfolio", consults: "No",
    qualifications: ["Degree", "Diploma", "Certification", "Portfolio", "Other"],
    regLabel: "Registration or certificate number", regHint: "(if any)", regPlaceholder: "Optional", practiceLabel: "Clinic, studio or practice name",
    specialisations: ["Weight management", "Stress and sleep", "Fitness recovery", "Healthy ageing", "Women's health"],
  },
};

/** Life coaches now choose Other; anyone already saved as a life coach still sees their card. */
export const PROFESSION_ORDER: Profession[] = ["nutritionist", "dietitian", "doctor", "gym_trainer", "yoga_instructor", "other"];
const GENDERS: ExpertGender[] = ["female", "male", "other", "unspecified"];
const LANGS = ["English", "Hindi", "Malayalam", "Tamil", "Gujarati", "Marathi", "Bengali", "Kannada", "Telugu"];
const SHOWN_AS: Record<Profession, string> = {
  nutritionist: "Nutritionist",
  dietitian: "Dietitian",
  doctor: "Doctor",
  gym_trainer: "Fitness coach",
  yoga_instructor: "Yoga instructor",
  life_coach: "Wellness coach",
  other: "Wellness expert",
};

const inputCls = "h-12 rounded-xl bg-white/70 px-4 text-[16px]";
const selectCls = "w-full [&_select]:h-12 [&_select]:rounded-xl [&_select]:bg-white [&_select]:pl-4 [&_select]:text-[16px]";

function Chips({ options, value, onChange, label, disabled }: { options: string[]; value: string[]; onChange: (v: string[]) => void; label: string; disabled?: boolean }) {
  const all = [...options, ...value.filter((v) => !options.includes(v))];
  return (
    <fieldset disabled={disabled}>
      <legend className="mb-3 text-[16px] font-semibold">{label}</legend>
      <div className="flex flex-wrap gap-2.5">
        {all.map((o) => {
          const on = value.includes(o);
          return (
            <button
              key={o}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? value.filter((x) => x !== o) : [...value, o])}
              className={cn("rounded-full border px-4 py-2.5 text-[16px] font-medium disabled:opacity-60", on ? "border-pine bg-mint" : "border-line bg-white/70 hover:border-sage")}
            >
              {o}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => {
            const v = window.prompt(`Add ${label.toLowerCase()}`)?.replace(/\|/g, " ").trim().slice(0, 40);
            if (v && !all.includes(v)) onChange([...value, v]);
          }}
          className="rounded-full border border-line bg-white/70 px-4 py-2.5 text-[16px] font-medium hover:border-sage disabled:opacity-60"
        >
          + Add
        </button>
      </div>
    </fieldset>
  );
}

const KEEP_READY = ["PAN card and Aadhaar card", "Your qualification or certificate, if you have one", "Bank account or UPI ID for payouts"];

const AFTER_APPLYING = [
  "Check the terms and conditions, and propose changes if you'd like",
  "FUYL reviews your application within 2 working days",
  "You're approved, or FUYL asks for changes with a note",
  "Your code and link go live and you start earning",
];

/** Beside the signup: what to keep ready and what happens next. The same for every profession. */
export function JoinGuide({ current, part }: { current?: Profession; part?: "keep" | "after" }) {
  if (part === "keep")
    return (
      <aside className="glass h-full rounded-[20px] p-5 sm:p-6">
        <h2 className="mb-3 text-[17px] font-semibold">Keep these ready</h2>
        <ul className="list-disc space-y-1.5 pl-5 text-[15px] text-muted-foreground">
          {KEEP_READY.map((x) => (
            <li key={x}>{x}</li>
          ))}
          {current === "doctor" ? <li>Your medical council registration</li> : null}
        </ul>
        <h2 className="mt-5 mb-3 border-t border-line pt-5 text-[17px] font-semibold">After you fill in your details</h2>
        <ol className="space-y-2 text-[15px]">
          {AFTER_APPLYING.map((x, i) => (
            <li key={x} className="flex items-start gap-3">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-white/70 text-[13px] font-semibold ring-1 ring-line">{i + 1}</span>
              <span className="text-muted-foreground">{x}</span>
            </li>
          ))}
        </ol>
      </aside>
    );
  if (part === "after")
    return (
      <aside className="glass rounded-[20px] p-5 sm:p-6">
        <h2 className="mb-3 text-[17px] font-semibold">After you fill in your details</h2>
        <ol className="space-y-2.5 text-[15px]">
          {AFTER_APPLYING.map((x, i) => (
            <li key={x} className="flex items-start gap-3">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-white/70 text-[13px] font-semibold ring-1 ring-line">{i + 1}</span>
              <span className="text-muted-foreground">{x}</span>
            </li>
          ))}
        </ol>
      </aside>
    );
  return (
    <aside className="h-fit glass space-y-6 rounded-[20px] p-6 sm:p-7">
      <section>
        <h2 className="mb-3 text-[17px] font-semibold">Keep these ready</h2>
        <ul className="list-disc space-y-1.5 pl-5 text-[15px] text-muted-foreground">
          {KEEP_READY.map((x) => (
            <li key={x}>{x}</li>
          ))}
          {current === "doctor" ? <li>Your medical council registration</li> : null}
        </ul>
      </section>
      <section className="border-t border-line pt-5">
        <h2 className="mb-3 text-[17px] font-semibold">After you fill in your details</h2>
        <ol className="space-y-2.5 text-[15px]">
          {AFTER_APPLYING.map((x, i) => (
            <li key={x} className="flex items-start gap-3">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-white/70 text-[13px] font-semibold ring-1 ring-line">{i + 1}</span>
              <span className="text-muted-foreground">{x}</span>
            </li>
          ))}
        </ol>
      </section>
    </aside>
  );
}

export type ProfileInitial = Pick<
  Expert,
  | "profession"
  | "professionOther"
  | "fullName"
  | "phone"
  | "dateOfBirth"
  | "gender"
  | "email"
  | "city"
  | "qualification"
  | "registrationNumber"
  | "yearsOfPractice"
  | "practiceName"
  | "specialisations"
  | "languages"
  | "shortBio"
  | "instagram"
  | "website"
  | "consultationsOptIn"
  | "status"
> &
  Partial<Pick<Expert, "id" | "photoAt">>;

/**
 * The profile form. `mode="join"` is signup step 1 (profession can change);
 * `mode="edit"` is an approved expert editing (profession locked).
 */
export function ProfileForm({
  initial,
  mode,
  locked = false,
  onSaved,
  onProfessionChange,
  save,
  beside,
}: {
  initial: ProfileInitial;
  /** join: signup step 1. edit: an approved expert (profession locked). admin: FUYL editing on the expert's behalf. */
  mode: "join" | "edit" | "admin";
  save?: (form: FormData) => Promise<ActionResult>;
  locked?: boolean;
  onSaved?: (andContinue: boolean) => void;
  onProfessionChange?: (p: Profession) => void;
  /** Signup: shown beside the form. `top` matches the profession card's height; `side` sits under it, next to the profile. */
  beside?: { top: ReactNode; side: ReactNode };
}) {
  const fresh = initial.status === "draft" && !initial.fullName;
  const [profession, setProfession] = useState<Profession>(initial.profession);
  const [professionOther, setProfessionOther] = useState(initial.professionOther ?? "");
  const [specs, setSpecs] = useState<string[]>(initial.specialisations ?? []);
  const [langs, setLangs] = useState<string[]>(initial.languages?.length ? initial.languages : ["English"]);
  const [bio, setBio] = useState(initial.shortBio ?? "");
  const [consults, setConsults] = useState(fresh ? true : initial.consultationsOptIn);
  const [pending, start] = useSafeTransition();
  const form = useRef<HTMLFormElement>(null);
  const info = PROFESSIONS[profession];
  const canConsult = info.consults !== "No";
  const professionLocked = locked || mode === "edit";

  // Submitted by hand: a form `action` would make React reset every field afterwards.
  const REG = (
    <div className="space-y-2">
      <Label htmlFor="registrationNumber" className="text-[16px] font-semibold">
        {info.regLabel} {info.regHint ? <span className="font-normal text-muted-foreground">{info.regHint}</span> : null}
      </Label>
      <Input id="registrationNumber" name="registrationNumber" maxLength={40} defaultValue={initial.registrationNumber} placeholder={info.regPlaceholder} className={inputCls} />
    </div>
  );

  const submit = (andContinue: boolean) => {
    if (!form.current) return;
    const fd = new FormData(form.current);
    start(async () => {
      const r = save ? await save(fd) : await saveProfile(null, fd);
      if (!r.ok) return void toast.error(r.error);
      toast.success(r.message ?? "Saved");
      onSaved?.(andContinue);
    });
  };

  return (
    <div className={beside ? "grid items-start gap-6 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]" : "space-y-6"}>
      <section className="glass self-stretch rounded-[20px] p-5 sm:p-6">
        <h2 className="mb-4 text-[21px] font-semibold">{mode === "edit" ? "Your profession" : "What is your profession?"}</h2>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3" role="radiogroup" aria-label="Profession">
          {(PROFESSION_ORDER.includes(initial.profession) ? PROFESSION_ORDER : [...PROFESSION_ORDER.slice(0, -1), initial.profession, "other" as const]).map((p) => {
            const P = PROFESSIONS[p];
            const on = p === profession;
            return (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={professionLocked && !on}
                onClick={() => {
                  if (p === profession) return;
                  setProfession(p);
                  setSpecs([]);
                  onProfessionChange?.(p);
                }}
                className={cn(
                  "relative flex min-h-16 items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors disabled:opacity-45",
                  on ? "border border-forest/25 bg-muted/60" : "border-line bg-white/70 hover:border-sage",
                )}
              >
                <P.icon className="size-6 shrink-0 text-pine" strokeWidth={1.6} aria-hidden />
                <span className="min-w-0">
                  <span className="block text-[16px] leading-tight font-semibold">{PROFESSION_LABEL[p]}</span>
                  <span className="mt-0.5 hidden text-[13px] leading-snug text-muted-foreground sm:block">{P.blurb}</span>
                </span>
              </button>
            );
          })}
        </div>
        {profession === "other" ? (
          <div className="mt-5 max-w-md space-y-2">
            <Label htmlFor="professionOther" className="text-[16px] font-semibold">Your profession</Label>
            <Input
              id="professionOther"
              maxLength={60}
              disabled={professionLocked}
              value={professionOther}
              onChange={(e) => setProfessionOther(e.target.value)}
              placeholder="e.g. Physiotherapist, life coach"
              className={inputCls}
            />
          </div>
        ) : null}
        <p className="mt-5 text-[15px] text-muted-foreground">
          Shown on your public profile as <strong className="text-foreground">{profession === "other" ? professionOther.trim() || SHOWN_AS.other : SHOWN_AS[profession]}</strong>.{" "}
          {mode === "edit" ? "To change your profession, contact FUYL; it needs a new review." : "Practise more than one? Choose your main profession and add the others under specialisations."}
        </p>
        {profession === "doctor" ? (
          <p className="mt-3 rounded-xl bg-ember-wash p-4 text-[15px] text-ember-ink">
            Doctors join on separate terms (consultation fee or content honorarium, no per-order commission) because of NMC conduct rules. FUYL will contact you before approval.
          </p>
        ) : null}
      </section>

      {beside ? <div className="self-stretch">{beside.top}</div> : null}

      <form
        ref={form}
        onSubmit={(e) => {
          e.preventDefault();
          submit(false);
        }}
        className="glass rounded-[20px] p-5 sm:p-6"
      >
        <fieldset disabled={locked} className="contents">
          <h2 className="mb-5 text-[21px] font-semibold">{profession === "other" ? "Your profile" : `Your ${PROFESSION_LABEL[profession].toLowerCase()} profile`}</h2>
          <input type="hidden" name="profession" value={profession} />
          <input type="hidden" name="professionOther" value={profession === "other" ? professionOther : ""} />
          <input type="hidden" name="specialisations" value={specs.join("|")} />
          <input type="hidden" name="languages" value={langs.join("|")} />
          <PhotoField src={mode === "admin" ? `/api/admin/photos/${initial.id}` : "/api/photo"} photoAt={initial.photoAt} editable={mode !== "admin" && !locked} />
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="fullName" className="text-[16px] font-semibold">Full name</Label>
              <Input id="fullName" name="fullName" autoComplete="name" required maxLength={80} defaultValue={initial.fullName} className={inputCls} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="phone" className="text-[16px] font-semibold">
                Mobile number <span className="font-normal text-muted-foreground">(verified)</span>
              </Label>
              <Input id="phone" readOnly value={initial.phone ? formatPhone(initial.phone) : ""} className={`${inputCls} text-muted-foreground`} />
              {mode === "admin" ? null : <p className="text-sm text-muted-foreground">The number you sign in with. To change it, contact FUYL.</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="dateOfBirth" className="text-[16px] font-semibold">Date of birth</Label>
              <Input id="dateOfBirth" name="dateOfBirth" type="date" autoComplete="bday" min="1925-01-01" defaultValue={initial.dateOfBirth} className={inputCls} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="gender" className="text-[16px] font-semibold">Gender</Label>
              <NativeSelect id="gender" name="gender" defaultValue={initial.gender ?? ""} className={selectCls}>
                <NativeSelectOption value="" disabled>Choose…</NativeSelectOption>
                {GENDERS.map((g) => (
                  <NativeSelectOption key={g} value={g}>{GENDER_LABEL[g]}</NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-2">
              <Label htmlFor="email" className="text-[16px] font-semibold">Email</Label>
              <Input id="email" name="email" type="email" autoComplete="email" maxLength={120} defaultValue={initial.email} placeholder="you@example.com" className={inputCls} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="city" className="text-[16px] font-semibold">City</Label>
              <Input id="city" name="city" autoComplete="address-level2" maxLength={60} defaultValue={initial.city} className={inputCls} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="qualification" className="text-[16px] font-semibold">Highest qualification</Label>
              <NativeSelect
                id="qualification"
                name="qualification"
                key={profession}
                defaultValue={profession === initial.profession && initial.qualification ? initial.qualification : ""}
                className={selectCls}
              >
                <NativeSelectOption value="" disabled>Choose…</NativeSelectOption>
                {/* Keep a saved qualification that isn't in today's list, so saving doesn't blank it. */}
                {profession === initial.profession && initial.qualification && !info.qualifications.includes(initial.qualification) ? (
                  <NativeSelectOption value={initial.qualification}>{initial.qualification}</NativeSelectOption>
                ) : null}
                {info.qualifications.map((q) => (
                  <NativeSelectOption key={q} value={q}>{q}</NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            {profession === "doctor" ? REG : null}
            <div className="space-y-2">
              <Label htmlFor="yearsOfPractice" className="text-[16px] font-semibold">Years of practice</Label>
              <NativeSelect id="yearsOfPractice" name="yearsOfPractice" defaultValue={initial.yearsOfPractice || "1 – 3 years"} className={selectCls}>
                {YEARS.map((y) => (
                  <NativeSelectOption key={y} value={y}>{y}</NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
          </div>

          <div className="mt-6 space-y-6">
            <Chips label="Specialisations" options={info.specialisations} value={specs} onChange={setSpecs} disabled={locked} />
            <Chips label="Languages you consult in" options={LANGS.slice(0, 5)} value={langs} onChange={setLangs} disabled={locked} />
            <div className="space-y-2">
              <Label htmlFor="shortBio" className="text-[16px] font-semibold">
                Short bio <span className="font-normal text-muted-foreground">(300 characters, shown on your FUYL profile)</span>
              </Label>
              <Textarea id="shortBio" name="shortBio" rows={3} maxLength={300} value={bio} onChange={(e) => setBio(e.target.value)} className="rounded-xl bg-white/70 p-4 text-[17px]" />
              <p className="text-right text-sm text-muted-foreground tabular">{bio.length}/300</p>
            </div>
            <details className="group rounded-xl border border-line bg-white/60" open={Boolean(initial.practiceName || initial.instagram || initial.website || (profession !== "doctor" && initial.registrationNumber))}>
              <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 py-2 text-[16px] font-semibold [&::-webkit-details-marker]:hidden">
                Add more details <span className="font-normal text-muted-foreground">(optional)</span>
                <ChevronDown className="ml-auto size-5 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
              </summary>
            <div className="grid gap-4 border-t border-line p-4 sm:grid-cols-2">
              {profession === "doctor" ? null : REG}
              <div className="space-y-2">
                <Label htmlFor="practiceName" className="text-[16px] font-semibold">{info.practiceLabel}</Label>
                <Input id="practiceName" name="practiceName" maxLength={80} defaultValue={initial.practiceName} className={inputCls} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="instagram" className="text-[16px] font-semibold">Instagram</Label>
                <Input id="instagram" name="instagram" maxLength={40} defaultValue={initial.instagram} placeholder="@handle" className={inputCls} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="website" className="text-[16px] font-semibold">LinkedIn or website</Label>
                <Input id="website" name="website" type="url" maxLength={200} defaultValue={initial.website} placeholder="https://" className={inputCls} />
              </div>
            </div>
            </details>
            {canConsult ? (
              <label className="flex items-start gap-4 rounded-xl bg-muted/70 p-5">
                <Checkbox className="mt-0.5 size-6 rounded-md" checked={consults} disabled={locked} onCheckedChange={(v) => setConsults(Boolean(v))} />
                <input type="hidden" name="consultationsOptIn" value={consults ? "on" : ""} />
                <span>
                  <span className="block text-[17px] font-semibold">I&apos;d like to take FUYL Free Consultations</span>
                  <span className="block text-[15px] text-muted-foreground">20-minute calls with leads FUYL assigns to you. You set your hours after approval.</span>
                </span>
              </label>
            ) : null}
          </div>

          {locked ? null : (
            <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
              {mode === "join" ? (
                <>
                  <Button type="submit" variant="outline" size="xl" disabled={pending} className="h-14 rounded-xl border border-forest/25 px-6 text-[17px]">
                    Save draft
                  </Button>
                  <Button type="button" size="xl" disabled={pending} className="h-14 rounded-xl px-7 text-[17px]" onClick={() => submit(true)}>
                    Save and continue
                  </Button>
                </>
              ) : (
                <Button type="submit" size="xl" disabled={pending} className="ml-auto h-14 rounded-xl px-7 text-[17px]">
                  {pending ? "Saving…" : "Save changes"}
                </Button>
              )}
            </div>
          )}
        </fieldset>
      </form>
      {beside ? <div className="space-y-6">{beside.side}</div> : null}
    </div>
  );
}
