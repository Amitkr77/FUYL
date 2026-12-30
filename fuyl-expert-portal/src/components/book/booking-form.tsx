"use client";

import {
  ArrowLeft,
  CalendarDays,
  Check,
  CheckCircle2,
  Dumbbell,
  FileText,
  HeartPulse,
  Leaf,
  Moon,
  Scale,
  ShieldCheck,
  Sparkles,
  Sunrise,
  Sun,
  Sunset,
  Video,
  Zap,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Goal } from "@/lib/domain/types";
import { clock12, GOAL_LABEL } from "@/lib/format";
import { cn } from "@/lib/utils";
import { requestConsultation, sendOtp, shareFoundReport, type BookingReport } from "@/server/actions";

const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const LANGUAGES = ["English", "Hindi", "Marathi", "Gujarati", "Tamil", "Telugu", "Kannada", "Malayalam", "Bengali"];
const GENDERS = [
  ["female", "Female"],
  ["male", "Male"],
  ["unspecified", "Prefer not to say"],
] as const;
const GOAL_ICON: Record<Goal, LucideIcon> = {
  energy: Zap,
  gut_health: Leaf,
  weight: Scale,
  fitness_recovery: Dumbbell,
  immunity: ShieldCheck,
  skin_hair: Sparkles,
  stress_sleep: Moon,
  general_wellness: HeartPulse,
};
const PARTS: { label: string; icon: LucideIcon; from: number; to: number }[] = [
  { label: "Morning", icon: Sunrise, from: 0, to: 12 },
  { label: "Afternoon", icon: Sun, from: 12, to: 17 },
  { label: "Evening", icon: Sunset, from: 17, to: 24 },
];
const STEPS = ["When", "About you", "Confirm"] as const;

export interface PoolDay {
  date: string;
  weekday: number;
  slots: { time: string; start: string }[];
}

type Gender = (typeof GENDERS)[number][0];

/** The visitor's wellness report, from the report's "Book a Free Consultation" button. */
export interface ReportHandoff {
  ref: string;
  name: string;
  email: string;
  phone: string;
  takenAt: string;
  wellness: number;
}

/** "12 Dec 2026", in IST so the server and browser agree. */
const reportDate = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
type Errors = Partial<Record<"slot" | "goals" | "name" | "gender" | "email" | "phone" | "otp" | "consent", string>>;

const ymd = (date: string) => date.split("-").map(Number) as [number, number, number];
const tenDigits = (raw: string) => raw.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function FieldError({ id, children }: { id: string; children?: string }) {
  if (!children) return null;
  return (
    <p id={id} role="alert" className="mt-2 text-[15px] font-medium text-rose-ink">
      {children}
    </p>
  );
}

/** `confirmWithin`: the promise from Admin → Settings, e.g. "4 working hours". */
export function BookingForm({ days, confirmWithin, assessmentUrl, report }: { days: PoolDay[]; confirmWithin: string; assessmentUrl?: string; report?: ReportHandoff }) {
  const router = useRouter();
  const firstOpen = days.findIndex((d) => d.slots.length);
  const [step, setStep] = useState(0);
  const [dayIdx, setDayIdx] = useState(Math.max(firstOpen, 0));
  const [slot, setSlot] = useState<string | null>(null);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [language, setLanguage] = useState("English");
  const [name, setName] = useState(report?.name ?? "");
  const [gender, setGender] = useState<Gender | null>(null);
  const [email, setEmail] = useState(report?.email ?? "");
  const [phone, setPhone] = useState(report?.phone ?? "");
  const [otp, setOtp] = useState("");
  const [otpFor, setOtpFor] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [consent, setConsent] = useState(false);
  const [shareReport, setShareReport] = useState(true);
  const [errors, setErrors] = useState<Errors>({});
  const [done, setDone] = useState<null | { when: string; id?: string; report?: BookingReport }>(null);
  const [offer, setOffer] = useState<"open" | "shared" | "declined">("open");
  const [sharing, startShare] = useTransition();
  const [pending, start] = useTransition();
  const [sending, startSend] = useTransition();
  const topRef = useRef<HTMLDivElement>(null);
  const otpRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const day = days[dayIdx];
  const chosen = day?.slots.find((s) => s.start === slot);
  const [, m, dd] = day ? ymd(day.date) : [0, 1, 1];
  const whenShort = chosen ? `${DAY[day.weekday]} ${dd} ${MONTH[m - 1]}, ${clock12(chosen.time)}` : "";
  const whenLong = chosen ? `${DAY_LONG[day.weekday]}, ${dd} ${MONTH_LONG[m - 1]}` : "";
  const digits = tenDigits(phone);
  const codeSent = otpFor !== null && otpFor === digits;

  const go = (n: number) => {
    setStep(n);
    setErrors({});
    // Bring the step into view on small screens, where the next step starts below the fold.
    requestAnimationFrame(() => topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const check = (n: number): Errors => {
    const e: Errors = {};
    if (n === 0 && !chosen) e.slot = "Pick a time to continue.";
    if (n === 1) {
      if (!goals.length) e.goals = "Pick at least one goal, so we can match the right expert.";
      if (name.trim().length < 2) e.name = "Enter your name.";
      if (!gender) e.gender = "Choose one. \"Prefer not to say\" is fine.";
    }
    if (n === 2) {
      if (!EMAIL_RE.test(email.trim())) e.email = "Enter a valid email, for example you@example.com.";
      if (!/^[6-9]\d{9}$/.test(digits)) e.phone = "Enter your 10-digit mobile number.";
      else if (!codeSent) e.otp = "Send yourself a code and enter it here.";
      else if (!/^\d{6}$/.test(otp)) e.otp = "Enter the 6-digit code from WhatsApp.";
      if (!consent) e.consent = "Please agree so we can arrange your call.";
    }
    return e;
  };

  const next = () => {
    const e = check(step);
    setErrors(e);
    if (Object.keys(e).length) return;
    go(step + 1);
  };

  const sendCode = () => {
    if (!/^[6-9]\d{9}$/.test(digits)) return setErrors((e) => ({ ...e, phone: "Enter your 10-digit mobile number." }));
    startSend(async () => {
      const r = await sendOtp(digits);
      if (!r.ok) return void setErrors((e) => ({ ...e, phone: r.error }));
      setOtpFor(digits);
      setOtp("");
      setCooldown(30);
      setErrors((e) => ({ ...e, phone: undefined, otp: undefined }));
      toast.success(r.devCode ? `${(r.message ?? "Code sent").replace(/\.$/, "")}. Dev code: ${r.devCode}` : (r.message ?? "Code sent on WhatsApp"));
      requestAnimationFrame(() => otpRef.current?.focus());
    });
  };

  const submit = () => {
    const e = check(2);
    setErrors(e);
    if (Object.keys(e).length || !chosen || !gender) return;
    start(async () => {
      const r = await requestConsultation({
        slotStart: chosen.start,
        name,
        email: email.trim(),
        phone: digits,
        otp,
        gender,
        goals,
        language,
        consent: true,
        ...(report ? (shareReport ? { assessmentRef: report.ref } : { assessmentDeclined: true }) : {}),
      });
      if (r.ok) {
        setDone({ when: `${whenLong}, ${clock12(chosen.time)}`, id: r.id, report: r.report });
        requestAnimationFrame(() => topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
        return;
      }
      if (r.error.startsWith("Someone just took that slot")) {
        // Back to the times, showing only those still free.
        toast.error(r.error);
        setSlot(null);
        go(0);
        router.refresh();
        return;
      }
      if (/code/i.test(r.error)) return void setErrors({ otp: r.error });
      toast.error(r.error);
    });
  };

  if (done) {
    return (
      <div ref={topRef} className="glass mx-auto max-w-xl scroll-mt-6 rounded-[24px] p-8 text-center">
        <span className="mx-auto grid size-16 place-items-center rounded-full bg-mint">
          <CheckCircle2 className="size-9 text-pine" aria-hidden />
        </span>
        <h2 className="mt-5 text-[28px] font-semibold tracking-[-0.02em]">Request received</h2>
        <p className="mt-2 text-[18px]">
          <strong>{done.when}</strong> <span className="text-muted-foreground">(IST)</span>
        </p>
        <ol className="mx-auto mt-7 max-w-sm space-y-4 text-left text-[16px]">
          <NextStep n={1} done>
            We&apos;re holding this time for you.
          </NextStep>
          <NextStep n={2}>We match you with an expert for your goals and language.</NextStep>
          <NextStep n={3}>You get their name and the video link on WhatsApp and email, usually within {confirmWithin}.</NextStep>
        </ol>
        {done.report?.shared || (done.report && offer === "shared") ? (
          <p className="mx-auto mt-8 flex max-w-md items-start gap-3 rounded-2xl bg-mint/70 p-5 text-left text-[16px] ring-1 ring-white">
            <FileText className="mt-0.5 size-5 shrink-0 text-pine" aria-hidden />
            <span>
              <strong>Your FUYL Wellness Report is shared with your expert</strong>, so they can prepare for your call.
            </span>
          </p>
        ) : done.report && offer === "open" ? (
          <div className="mx-auto mt-8 max-w-md rounded-2xl bg-mint/70 p-5 text-left ring-1 ring-white">
            <p className="text-[17px] font-semibold">We found your FUYL Wellness Report</p>
            <p className="mt-1 text-[15px] text-foreground/80">
              From {reportDate(done.report.takenAt)}, Wellness Score {done.report.wellness} out of 100. Share it with your expert, so they can prepare for your call? They&apos;ll see your
              answers, including any health conditions and medicines you mentioned.
            </p>
            <div className="mt-4 flex flex-wrap gap-2.5">
              <Button
                type="button"
                disabled={sharing}
                onClick={() => {
                  const token = done.report && !done.report.shared ? done.report.offerToken : "";
                  startShare(async () => {
                    const r = await shareFoundReport(done.id ?? "", token);
                    if (r.ok) setOffer("shared");
                    else toast.error(r.error);
                  });
                }}
                className="h-12 rounded-xl px-5 text-[16px] font-semibold"
              >
                {sharing ? "Sharing…" : "Share my report"}
              </Button>
              <Button type="button" variant="ghost" disabled={sharing} onClick={() => setOffer("declined")} className="h-12 rounded-xl px-4 text-[16px]">
                No thanks
              </Button>
            </div>
          </div>
        ) : done.report ? null : assessmentUrl ? (
          <div className="mx-auto mt-8 max-w-md rounded-2xl bg-mint/70 p-5 text-left ring-1 ring-white">
            <p className="text-[17px] font-semibold">Get more from your call</p>
            <p className="mt-1 text-[15px] text-foreground/80">
              Take the free FUYL assessment before the call (about 5 minutes) and keep your report ready. Your expert can then give you clearer, more personal advice.
            </p>
            <a
              href={assessmentUrl}
              target="_blank"
              rel="noopener"
              className="mt-4 inline-flex h-12 items-center justify-center rounded-xl bg-forest px-6 text-[16px] font-semibold text-white hover:bg-forest/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
            >
              Take the assessment
            </a>
            <p className="mt-2 text-[13px] text-muted-foreground">Opens in a new tab. We&apos;ve also sent you the link by email.</p>
          </div>
        ) : null}
        <p className="mt-7 text-[15px] text-muted-foreground">
          If that time doesn&apos;t work out, we&apos;ll offer you another.{" "}
          <Link href={done.id ? `/help?ref=${encodeURIComponent(done.id)}` : "/help"} className="font-medium text-foreground underline underline-offset-4">
            Get help
          </Link>
        </p>
      </div>
    );
  }

  const chipBase = "rounded-full border px-4 py-2.5 text-[16px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest";
  const chipOn = "border-forest bg-forest text-white";
  const chipOff = "border-line bg-white/80 hover:border-pine";
  const inputCls = "h-14 rounded-2xl bg-white/80 px-5 text-[17px]";

  return (
    <div ref={topRef} className="grid scroll-mt-6 grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
      <div className="glass min-w-0 rounded-[24px] p-5 sm:p-8">
        {report ? (
          <p className="mb-6 flex items-start gap-3 rounded-2xl bg-mint/70 px-4 py-3.5 text-[15px] ring-1 ring-white">
            <FileText className="mt-0.5 size-5 shrink-0 text-pine" aria-hidden />
            <span>
              {shareReport ? (
                <>
                  <strong>Your FUYL Wellness Report</strong> ({reportDate(report.takenAt)}, score {report.wellness}) will be shared with your expert. You can change this before you confirm.
                </>
              ) : (
                <>Your FUYL Wellness Report won&apos;t be shared. You can tick it again before you confirm.</>
              )}
            </span>
          </p>
        ) : null}

        {/* Progress */}
        <ol className="mb-8 grid grid-cols-3 gap-2" aria-label="Booking steps">
          {STEPS.map((label, i) => {
            const state = i < step ? "done" : i === step ? "current" : "todo";
            return (
              <li key={label}>
                <button
                  type="button"
                  disabled={i >= step}
                  onClick={() => go(i)}
                  aria-current={state === "current" ? "step" : undefined}
                  className="group w-full text-left disabled:cursor-default"
                >
                  <span className={cn("block h-1.5 rounded-full transition-colors", state === "todo" ? "bg-line" : "bg-forest")} />
                  <span className={cn("mt-2 flex items-center gap-1.5 text-[14px] font-medium", state === "todo" ? "text-muted-foreground" : "text-forest")}>
                    {state === "done" ? <Check className="size-4" aria-hidden /> : <span className="tabular">{i + 1}.</span>}
                    <span className={cn(state === "done" && "group-hover:underline")}>{label}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>

        {step === 0 ? (
          <section aria-labelledby="s-when">
            <h2 id="s-when" className="text-[24px] font-semibold tracking-[-0.02em]">
              When suits you?
            </h2>
            <p className="mt-1 text-[16px] text-muted-foreground">All times are India time (IST). The call takes 20 minutes.</p>

            <p className="mt-6 mb-3 text-[15px] font-medium text-muted-foreground">
              {MONTH_LONG[m - 1]} {day ? ymd(day.date)[0] : ""}
            </p>
            <div className="-mx-1 flex gap-2.5 overflow-x-auto px-1 pb-2" role="radiogroup" aria-label="Date">
              {days.map((d, i) => {
                const [, dm, ddd] = ymd(d.date);
                const on = i === dayIdx;
                const empty = !d.slots.length;
                return (
                  <button
                    key={d.date}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={`${DAY_LONG[d.weekday]} ${ddd} ${MONTH_LONG[dm - 1]}, ${empty ? "fully booked" : `${d.slots.length} times free`}`}
                    disabled={empty}
                    onClick={() => {
                      setDayIdx(i);
                      setSlot(null);
                    }}
                    className={cn(
                      "grid h-[92px] w-[76px] shrink-0 content-center justify-items-center gap-0.5 rounded-2xl border text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest",
                      on ? "border-forest bg-forest text-white" : empty ? "border-transparent bg-black/[0.03] text-muted-foreground/70" : "border-line bg-white/80 hover:border-pine",
                    )}
                  >
                    <span className="text-[14px]">{DAY[d.weekday]}</span>
                    <span className="text-[24px] leading-none font-semibold tabular">{ddd}</span>
                    <span className={cn("text-[12px]", on ? "text-white/75" : "text-muted-foreground")}>{empty ? "Full" : `${d.slots.length} free`}</span>
                  </button>
                );
              })}
            </div>

            {day?.slots.length ? (
              <div className="mt-6 space-y-5">
                {PARTS.map((part) => {
                  const list = day.slots.filter((s) => {
                    const h = Number(s.time.slice(0, 2));
                    return h >= part.from && h < part.to;
                  });
                  if (!list.length) return null;
                  const Icon = part.icon;
                  return (
                    <div key={part.label}>
                      <p className="mb-2.5 flex items-center gap-2 text-[15px] font-medium text-muted-foreground">
                        <Icon className="size-4" aria-hidden />
                        {part.label}
                      </p>
                      <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4" role="radiogroup" aria-label={`${part.label} times`}>
                        {list.map((s) => {
                          const on = s.start === slot;
                          return (
                            <button
                              key={s.start}
                              type="button"
                              role="radio"
                              aria-checked={on}
                              onClick={() => {
                                setSlot(s.start);
                                setErrors({});
                              }}
                              className={cn(
                                "h-12 rounded-xl border text-[16px] font-semibold tabular transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest",
                                on ? chipOn : chipOff,
                              )}
                            >
                              {clock12(s.time)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="mt-6 rounded-2xl bg-black/[0.03] p-5 text-muted-foreground">This day is fully booked. Pick another day.</p>
            )}
            <FieldError id="e-slot">{errors.slot}</FieldError>
          </section>
        ) : null}

        {step === 1 ? (
          <section aria-labelledby="s-about" className="space-y-7">
            <div>
              <h2 id="s-about" className="text-[24px] font-semibold tracking-[-0.02em]">
                Tell us a little about you
              </h2>
              <p className="mt-1 text-[16px] text-muted-foreground">So we can match you with the right expert.</p>
            </div>

            <fieldset aria-describedby={errors.goals ? "e-goals" : undefined}>
              <legend className="mb-3 text-[17px] font-medium">
                What would you like help with? <span className="font-normal text-muted-foreground">Pick any</span>
              </legend>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {(Object.keys(GOAL_LABEL) as Goal[]).map((g) => {
                  const on = goals.includes(g);
                  const Icon = GOAL_ICON[g];
                  return (
                    <button
                      key={g}
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        setGoals((xs) => (on ? xs.filter((x) => x !== g) : [...xs, g]));
                        setErrors((e) => ({ ...e, goals: undefined }));
                      }}
                      className={cn(
                        "flex min-h-[84px] flex-col items-start justify-between gap-2 rounded-2xl border p-3.5 text-left text-[15px] leading-tight font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest",
                        on ? "border-forest bg-forest text-white" : "border-line bg-white/80 hover:border-pine",
                      )}
                    >
                      <span className="flex w-full items-center justify-between">
                        <Icon className={cn("size-5", on ? "text-white" : "text-pine")} aria-hidden />
                        {on ? <Check className="size-4" aria-hidden /> : null}
                      </span>
                      {GOAL_LABEL[g]}
                    </button>
                  );
                })}
              </div>
              <FieldError id="e-goals">{errors.goals}</FieldError>
            </fieldset>

            <fieldset>
              <legend className="mb-3 text-[17px] font-medium">Language for the call</legend>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Language">
                {LANGUAGES.map((l) => (
                  <button key={l} type="button" role="radio" aria-checked={language === l} onClick={() => setLanguage(l)} className={cn(chipBase, language === l ? chipOn : chipOff)}>
                    {l}
                  </button>
                ))}
              </div>
            </fieldset>

            <div>
              <Label htmlFor="b-name" className="mb-2 text-[17px]">
                Your name
              </Label>
              <Input
                id="b-name"
                autoComplete="name"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setErrors((x) => ({ ...x, name: undefined }));
                }}
                placeholder="Full name"
                aria-invalid={Boolean(errors.name)}
                aria-describedby={errors.name ? "e-name" : undefined}
                className={inputCls}
              />
              <FieldError id="e-name">{errors.name}</FieldError>
            </div>

            <fieldset aria-describedby={errors.gender ? "e-gender" : undefined}>
              <legend className="mb-3 text-[17px] font-medium">Gender</legend>
              <div className="grid grid-cols-3 gap-1 rounded-2xl border border-line bg-white/60 p-1" role="radiogroup" aria-label="Gender">
                {GENDERS.map(([v, l]) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={gender === v}
                    onClick={() => {
                      setGender(v);
                      setErrors((e) => ({ ...e, gender: undefined }));
                    }}
                    className={cn(
                      "min-h-11 rounded-xl px-2 text-[15px] leading-tight font-medium transition-colors focus-visible:outline-2 focus-visible:outline-forest",
                      gender === v ? "bg-forest text-white" : "hover:bg-white",
                    )}
                  >
                    {l}
                  </button>
                ))}
              </div>
              <FieldError id="e-gender">{errors.gender}</FieldError>
            </fieldset>
          </section>
        ) : null}

        {step === 2 ? (
          <section aria-labelledby="s-confirm" className="space-y-7">
            <div>
              <h2 id="s-confirm" className="text-[24px] font-semibold tracking-[-0.02em]">
                Where should we send the details?
              </h2>
              <p className="mt-1 text-[16px] text-muted-foreground">Your expert&apos;s name and the video link arrive on WhatsApp and email.</p>
            </div>

            <div>
              <Label htmlFor="b-email" className="mb-2 text-[17px]">
                Email
              </Label>
              <Input
                id="b-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setErrors((x) => ({ ...x, email: undefined }));
                }}
                placeholder="you@example.com"
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? "e-email" : undefined}
                className={inputCls}
              />
              <FieldError id="e-email">{errors.email}</FieldError>
            </div>

            <div>
              <Label htmlFor="b-phone" className="mb-2 text-[17px]">
                WhatsApp number
              </Label>
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <div className={cn("flex flex-1 items-center rounded-2xl border bg-white/80 focus-within:ring-3 focus-within:ring-ring/50", errors.phone ? "border-destructive" : "border-input")}>
                  <span className="border-r border-line px-4 text-[17px] text-muted-foreground">+91</span>
                  <input
                    id="b-phone"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value.replace(/[^\d\s]/g, "").slice(0, 12));
                      setErrors((x) => ({ ...x, phone: undefined, otp: undefined }));
                    }}
                    placeholder="98765 43210"
                    aria-invalid={Boolean(errors.phone)}
                    aria-describedby={errors.phone ? "e-phone" : undefined}
                    className="h-14 min-w-0 flex-1 rounded-r-2xl bg-transparent px-4 text-[17px] tabular outline-none"
                  />
                </div>
                <Button type="button" variant="outline" disabled={sending || cooldown > 0} onClick={sendCode} className="h-14 shrink-0 rounded-2xl px-5 text-[16px]">
                  {sending ? "Sending…" : cooldown > 0 ? `Resend in ${cooldown}s` : codeSent ? "Resend code" : "Send code"}
                </Button>
              </div>
              <FieldError id="e-phone">{errors.phone}</FieldError>
              {!codeSent && !errors.phone ? <p className="mt-2 text-[14px] text-muted-foreground">We&apos;ll send a 6-digit code on WhatsApp to check it&apos;s your number.</p> : null}

              {codeSent ? (
                <div className="mt-4">
                  <Label htmlFor="b-otp" className="mb-2 text-[16px]">
                    Code from WhatsApp
                  </Label>
                  <Input
                    ref={otpRef}
                    id="b-otp"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={otp}
                    onChange={(e) => {
                      setOtp(e.target.value.replace(/\D/g, ""));
                      setErrors((x) => ({ ...x, otp: undefined }));
                    }}
                    placeholder="••••••"
                    aria-invalid={Boolean(errors.otp)}
                    aria-describedby={errors.otp ? "e-otp" : undefined}
                    className={cn(inputCls, "max-w-[220px] text-center text-[22px] tracking-[0.4em] tabular")}
                  />
                </div>
              ) : null}
              <FieldError id="e-otp">{errors.otp}</FieldError>
            </div>

            {report ? (
              <div>
                <label className="flex items-start gap-3.5 text-[15px] leading-relaxed">
                  <Checkbox className="mt-0.5 size-6 rounded-md" checked={shareReport} onCheckedChange={(v) => setShareReport(Boolean(v))} />
                  <span>
                    <span className="font-semibold">Share my FUYL Wellness Report ({reportDate(report.takenAt)}) with my expert</span>
                    <span className="block text-muted-foreground">
                      They&apos;ll see your score, focus areas and answers, including any health conditions and medicines you mentioned, until shortly after your call.
                    </span>
                  </span>
                </label>
              </div>
            ) : null}

            <div>
              <label className="flex items-start gap-3.5 text-[15px] leading-relaxed text-muted-foreground">
                <Checkbox
                  className="mt-0.5 size-6 rounded-md"
                  checked={consent}
                  onCheckedChange={(v) => {
                    setConsent(Boolean(v));
                    setErrors((x) => ({ ...x, consent: undefined }));
                  }}
                  aria-invalid={Boolean(errors.consent)}
                />
                I agree that FUYL may contact me on WhatsApp and email, and share these details with the expert assigned to my consultation.
              </label>
              <FieldError id="e-consent">{errors.consent}</FieldError>
            </div>
          </section>
        ) : null}

        {/* Navigation */}
        <div className="mt-9 flex items-center gap-3 border-t border-line pt-6">
          {step > 0 ? (
            <Button type="button" variant="ghost" onClick={() => go(step - 1)} className="h-14 rounded-2xl px-4 text-[16px]">
              <ArrowLeft className="size-4" aria-hidden />
              Back
            </Button>
          ) : null}
          {step < 2 ? (
            <Button type="button" onClick={next} className="h-14 flex-1 rounded-2xl text-[17px] font-semibold">
              {step === 0 ? (chosen ? `Continue with ${clock12(chosen.time)}` : "Continue") : "Continue"}
            </Button>
          ) : (
            <Button type="button" onClick={submit} disabled={pending} className="h-14 flex-1 rounded-2xl text-[17px] font-semibold">
              {pending ? "Sending…" : "Request my free call"}
            </Button>
          )}
        </div>
      </div>

      {/* Summary: beside the form on wide screens, under it on phones. */}
      <aside className="glass rounded-[24px] p-6 lg:sticky lg:top-6" aria-label="Your booking">
        <p className="text-[15px] font-medium text-muted-foreground">Your free consultation</p>
        <dl className="mt-4 space-y-4 text-[16px]">
          <SummaryRow icon={CalendarDays} label="When">
            {chosen ? (
              <>
                {whenShort} <span className="text-muted-foreground">IST</span>
              </>
            ) : (
              <span className="text-muted-foreground">Not picked yet</span>
            )}
          </SummaryRow>
          <SummaryRow icon={Video} label="Call">
            20 minutes on video, free
          </SummaryRow>
          <SummaryRow icon={HeartPulse} label="For">
            {goals.length ? goals.map((g) => GOAL_LABEL[g]).join(", ") : <span className="text-muted-foreground">Your goals</span>}
            <span className="text-muted-foreground"> · {language}</span>
          </SummaryRow>
          {report ? (
            <SummaryRow icon={FileText} label="Wellness report">
              {shareReport ? `Shared, score ${report.wellness}` : <span className="text-muted-foreground">Not shared</span>}
            </SummaryRow>
          ) : null}
        </dl>
        <div className="mt-6 border-t border-line pt-5">
          <p className="text-[15px] font-medium">What happens next</p>
          <ol className="mt-3 space-y-3 text-[15px] text-muted-foreground">
            <NextStep n={1}>We match you with an expert for your goals and language.</NextStep>
            <NextStep n={2}>Their name and the video link arrive on WhatsApp and email, usually within {confirmWithin}.</NextStep>
            <NextStep n={3}>Join the call. No payment, no obligation.</NextStep>
          </ol>
        </div>
      </aside>
    </div>
  );
}

function SummaryRow({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <Icon className="mt-0.5 size-5 shrink-0 text-pine" aria-hidden />
      <div className="min-w-0">
        <dt className="sr-only">{label}</dt>
        <dd>{children}</dd>
      </div>
    </div>
  );
}

function NextStep({ n, done, children }: { n: number; done?: boolean; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className={cn("grid size-6 shrink-0 place-items-center rounded-full text-[13px] font-semibold", done ? "bg-forest text-white" : "bg-mint text-forest")}>
        {done ? <Check className="size-3.5" aria-hidden /> : n}
      </span>
      <span>{children}</span>
    </li>
  );
}
