"use client";

import { CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { Goal } from "@/lib/domain/types";
import { clock12, GOAL_LABEL } from "@/lib/format";
import { cn } from "@/lib/utils";
import { requestConsultation, sendOtp } from "@/server/actions";

const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LANGUAGES = ["English", "Hindi", "Marathi", "Gujarati", "Tamil", "Telugu", "Kannada", "Malayalam", "Bengali"];
const GENDERS = [
  ["female", "Female"],
  ["male", "Male"],
  ["unspecified", "Prefer not to say"],
] as const;

export interface PoolDay {
  date: string;
  weekday: number;
  slots: { time: string; start: string }[];
}

const chip = (on: boolean) =>
  cn(
    "rounded-full border-2 px-5 py-3 text-[17px] font-medium transition-colors",
    on ? "border-pine bg-mint text-forest" : "border-line bg-white/70 hover:border-sage",
  );

/** `confirmWithin`: the promise from Admin → Settings, e.g. "4 working hours". */
export function BookingForm({ days, confirmWithin }: { days: PoolDay[]; confirmWithin: string }) {
  const router = useRouter();
  const firstOpen = days.findIndex((d) => d.slots.length);
  const [dayIdx, setDayIdx] = useState(Math.max(firstOpen, 0));
  const [slot, setSlot] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [gender, setGender] = useState<(typeof GENDERS)[number][0] | null>(null);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [language, setLanguage] = useState("English");
  const [consent, setConsent] = useState(false);
  const [done, setDone] = useState<null | { when: string; id?: string }>(null);
  const [pending, start] = useTransition();
  const [sending, startSend] = useTransition();

  const day = days[dayIdx];
  const chosen = day?.slots.find((s) => s.start === slot);
  const [, m, dd] = day?.date.split("-").map(Number) ?? [0, 1, 1];
  const whenLabel = chosen ? `${DAY[day.weekday]} ${dd} ${MONTH[m - 1]}, ${clock12(chosen.time)}` : "";

  if (done) {
    return (
      <div className="glass rounded-[20px] p-7 text-center">
        <CheckCircle2 className="mx-auto size-14 text-pine" aria-hidden />
        <h2 className="mt-4 text-[26px] font-semibold">Request received</h2>
        <p className="mt-2 text-[17px] text-muted-foreground">
          You asked for <strong className="text-foreground">{done.when}</strong>. We&apos;re matching you with the right expert and will send
          their name and a video link on WhatsApp and email, usually within {confirmWithin}. If we can&apos;t make that time, we&apos;ll tell you
          and help you pick another.
        </p>
        <p className="mt-5 text-[16px] text-muted-foreground">
          Something not right?{" "}
          <Link href={done.id ? `/help?ref=${encodeURIComponent(done.id)}` : "/help"} className="font-medium text-foreground underline underline-offset-4">
            Get help
          </Link>
        </p>
      </div>
    );
  }

  const submit = () =>
    start(async () => {
      if (!chosen) return void toast.error("Pick a time first.");
      if (!gender) return void toast.error("Choose an option for gender (\"Prefer not to say\" is fine).");
      const r = await requestConsultation({ slotStart: chosen.start, name, email, phone, otp, gender, goals, language, consent: consent as true });
      if (r.ok) return void setDone({ when: whenLabel, id: r.id });
      toast.error(r.error);
      if (r.error.startsWith("Someone just took that slot")) {
        // Show the times that are actually still free.
        setSlot(null);
        router.refresh();
      }
    });

  const inputCls = "h-16 rounded-2xl bg-white/70 px-6 text-[18px]";

  return (
    <form
      className="space-y-9"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <section>
        <h2 className="mb-4 text-[22px] font-semibold">1. Pick a date and time (IST)</h2>
        <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-1" role="radiogroup" aria-label="Date">
          {days.map((d, i) => {
            const [, dm, ddd] = d.date.split("-").map(Number);
            const on = i === dayIdx;
            const empty = !d.slots.length;
            return (
              <button
                key={d.date}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={`${DAY[d.weekday]} ${ddd} ${MONTH[dm - 1]}${empty ? ", fully booked" : ""}`}
                disabled={empty}
                onClick={() => {
                  setDayIdx(i);
                  setSlot(null);
                }}
                className={cn(
                  "grid h-[88px] w-[84px] shrink-0 place-items-center content-center rounded-2xl border-2 text-center",
                  on ? "border-forest bg-forest text-white" : empty ? "border-transparent bg-sand text-muted-foreground" : "border-line bg-white/70",
                )}
              >
                <span className="text-[15px]">{DAY[d.weekday]}</span>
                <span className="text-[24px] font-semibold">{ddd}</span>
              </button>
            );
          })}
        </div>
        {day?.slots.length ? (
          <div className="mt-4 grid grid-cols-3 gap-3" role="radiogroup" aria-label="Time">
            {day.slots.map((s) => {
              const on = s.start === slot;
              return (
                <button
                  key={s.start}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setSlot(s.start)}
                  className={cn(
                    "h-16 rounded-2xl border-2 text-[19px] font-semibold tabular",
                    on ? "border-forest bg-forest text-white" : "border-pine/60 bg-white/70 hover:border-forest",
                  )}
                >
                  {clock12(s.time)}
                </button>
              );
            })}
          </div>
        ) : (
          <p className="mt-4 rounded-2xl bg-sand p-5 text-muted-foreground">No free times on this day. Pick another day, or check back soon.</p>
        )}
      </section>

      <section className="space-y-6">
        <h2 className="text-[22px] font-semibold">2. Your details</h2>
        <div className="space-y-2">
          <Label htmlFor="b-name" className="text-[17px]">Full name</Label>
          <Input id="b-name" autoComplete="name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" className={inputCls} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="b-email" className="text-[17px]">Email</Label>
          <Input id="b-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className={inputCls} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="b-phone" className="text-[17px]">Phone (WhatsApp)</Label>
          <div className="flex gap-3">
            <Input id="b-phone" type="tel" inputMode="tel" autoComplete="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98XXX XXXXX" className={cn(inputCls, "flex-1")} />
            <Button
              type="button"
              variant="outline"
              disabled={sending}
              className="h-16 shrink-0 rounded-2xl border border-forest/25 px-6 text-[17px]"
              onClick={() =>
                startSend(async () => {
                  const r = await sendOtp(phone);
                  if (!r.ok) return void toast.error(r.error);
                  setOtpSent(true);
                  toast.success(r.devCode ? `${(r.message ?? "Code sent").replace(/\.$/, "")}. Dev code: ${r.devCode}` : r.message);
                })
              }
            >
              {otpSent ? "Resend" : "Send OTP"}
            </Button>
          </div>
          {otpSent ? (
            <Input
              aria-label="6-digit code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
              placeholder="6-digit code"
              className={cn(inputCls, "mt-3 tracking-[0.3em]")}
            />
          ) : null}
        </div>
        <fieldset className="space-y-3">
          <legend className="mb-3 text-[17px] font-medium">Gender</legend>
          <div className="grid grid-cols-3 gap-3">
            {GENDERS.map(([v, l]) => (
              <button key={v} type="button" aria-pressed={gender === v} onClick={() => setGender(v)} className={cn(chip(gender === v), "leading-tight")}>
                {l}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-3 text-[17px] font-medium">
            Main goals <span className="font-normal text-muted-foreground">· pick any</span>
          </legend>
          <div className="flex flex-wrap gap-3">
            {(Object.keys(GOAL_LABEL) as Goal[]).map((g) => {
              const on = goals.includes(g);
              return (
                <button key={g} type="button" aria-pressed={on} onClick={() => setGoals((xs) => (on ? xs.filter((x) => x !== g) : [...xs, g]))} className={chip(on)}>
                  {GOAL_LABEL[g]}
                </button>
              );
            })}
          </div>
        </fieldset>
        <div className="space-y-2">
          <Label htmlFor="b-lang" className="text-[17px]">Preferred language</Label>
          <NativeSelect id="b-lang" value={language} onChange={(e) => setLanguage(e.target.value)} className="w-full [&_select]:h-16 [&_select]:rounded-2xl [&_select]:bg-white [&_select]:pl-6 [&_select]:text-[18px]">
            {LANGUAGES.map((l) => (
              <NativeSelectOption key={l} value={l}>{l}</NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <label className="flex items-start gap-4 text-[16px] leading-relaxed text-muted-foreground">
          <Checkbox className="mt-1 size-6 rounded-md" checked={consent} onCheckedChange={(v) => setConsent(Boolean(v))} />
          I agree that FUYL may contact me on WhatsApp and email, and share these details with the expert assigned to my consultation.
        </label>
      </section>

      <div>
        <Button type="submit" disabled={pending || !chosen} className="h-[68px] w-full rounded-2xl text-[19px] font-semibold">
          {pending ? "Sending…" : chosen ? `Request ${whenLabel}` : "Pick a time to continue"}
        </Button>
        <p className="mt-4 text-center text-[15px] leading-relaxed text-muted-foreground">
          We&apos;ll match you with an expert and confirm their name on WhatsApp and email, usually within {confirmWithin}.
        </p>
      </div>
    </form>
  );
}
