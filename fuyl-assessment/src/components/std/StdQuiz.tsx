"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, m } from "motion/react";
import clsx from "clsx";
import { ArrowLeft, ArrowRight, Check, Lock } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Honeypot, useHumanCheck } from "@/components/security/HumanCheck";
import { api, ApiError } from "@/lib/client";
import { suggestEmail } from "@/lib/emailTypo";
import { asksPR2, dietOf, isUnder18, pickedAreas, screens, screenProblem, type Answers, type Screen } from "@/std/flow";
import { PROTEIN_EXAMPLES, type Question } from "@/std/questions";
import { AREA, UNDER_18_MESSAGE } from "@/std/rules";
import { CONTACT_NOTICE, EMPLOYER_NOTE, TICK_MARKETING, TICK_REPORT } from "@/std/rules/copy";

/**
 * The standard assessment (Frozen Spec v1, "Quiz design rules"): one-tap
 * screens built from the answers by `screens()`, the same function the server
 * re-checks. Answers stay in this browser (localStorage) until the contact
 * step, so someone who leaves early leaves no personal record; only anonymous
 * funnel events are sent before that.
 */

const STORE = "fuyl-std-v1";
const MAX_AGE_MS = 14 * 86_400_000;
const STAGES = ["About you", "Safety", "Your priorities", "Your habits", "Supplements", "Your report"] as const;
const PRIVACY_URL = "https://fuyl.in/policies/privacy-policy";

type Utm = { source?: string; medium?: string; campaign?: string; content?: string; term?: string };
type Saved = { v: 1; at: number; sid: string; answers: Answers; at_screen?: string; company?: string; utm?: Utm };
type Place = { kind: "screen"; id: string } | { kind: "contact" } | { kind: "under18" };

const newSid = () => {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
};

function load(): Saved | null {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) ?? "null") as Saved | null;
    if (!s || s.v !== 1 || Date.now() - s.at > MAX_AGE_MS) return null;
    return s;
  } catch {
    return null;
  }
}

/** Age band and gender once answered: lets the admin filters reach the funnel. Never contact details. */
const who = (a: Answers) => ({
  age: typeof a.P1 === "string" ? a.P1 : undefined,
  gender: typeof a.P2 === "string" ? a.P2 : undefined,
});

function track(
  sid: string,
  step: string,
  extra: { screen?: string; company?: string; utm?: Utm; age?: string; gender?: string } = {},
) {
  try {
    void fetch("/api/std/event", {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sid,
        step,
        screen: extra.screen,
        company: extra.company,
        source: extra.utm?.source,
        campaign: extra.utm?.campaign,
        age: extra.age,
        gender: extra.gender,
      }),
    }).catch(() => {});
  } catch {
    /* analytics never blocks the quiz */
  }
}

export function StdQuiz() {
  const router = useRouter();
  const params = useSearchParams();
  const [ready, setReady] = useState(false);
  const [answers, setAnswers] = useState<Answers>({});
  const [place, setPlace] = useState<Place>({ kind: "screen", id: "P1" });
  const [sid, setSid] = useState("");
  const [company, setCompany] = useState<string | undefined>();
  const [utm, setUtm] = useState<Utm | undefined>();
  const [resumed, setResumed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dir, setDir] = useState(1);
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Restore a quiz in progress (same browser), else start fresh with this visit's campaign tags and company code.
  useEffect(() => {
    const saved = load();
    const fromUrl: Utm = {};
    for (const k of ["source", "medium", "campaign", "content", "term"] as const) {
      const v = params.get(`utm_${k}`);
      if (v) fromUrl[k] = v.slice(0, 120);
    }
    const code = (params.get("c") ?? params.get("company") ?? "").trim().toUpperCase();
    const urlCompany = /^[A-Z0-9_-]{2,24}$/.test(code) ? code : undefined;
    const s: Saved = saved ?? { v: 1, at: Date.now(), sid: newSid(), answers: {} };
    if (Object.keys(fromUrl).length) s.utm = fromUrl;
    if (urlCompany) s.company = urlCompany;
    // Browser storage only exists after mount; restoring it here avoids a hydration mismatch.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSid(s.sid);
    setAnswers(s.answers);
    setCompany(s.company);
    setUtm(s.utm);
    const list = screens(s.answers);
    if (saved && s.at_screen) {
      if (s.at_screen === "contact") setPlace({ kind: "contact" });
      else if (list.some((x) => x.id === s.at_screen)) setPlace({ kind: "screen", id: s.at_screen });
      setResumed(Object.keys(s.answers).length > 0);
    }
    if (!saved) track(s.sid, "start", { company: s.company, utm: s.utm });
    setReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const placeKey = place.kind === "screen" ? place.id : place.kind;

  // Keep the browser copy current.
  useEffect(() => {
    if (!ready) return;
    const s: Saved = { v: 1, at: Date.now(), sid, answers, at_screen: placeKey, company, utm };
    try {
      localStorage.setItem(STORE, JSON.stringify(s));
    } catch {
      /* private mode: the quiz still works, it just won't survive a reload */
    }
  }, [ready, sid, answers, placeKey, company, utm]);

  // One funnel row per screen reached.
  useEffect(() => {
    if (!ready || !sid) return;
    if (place.kind === "screen") track(sid, "screen", { screen: place.id, company, utm, ...who(answers) });
    else if (place.kind === "contact") track(sid, "contact_view", { company, utm, ...who(answers) });
    else track(sid, "under18", { company, utm, ...who(answers) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, placeKey]);

  useEffect(() => () => void (advanceTimer.current && clearTimeout(advanceTimer.current)), []);

  const list = useMemo(() => screens(answers), [answers]);
  const index = place.kind === "screen" ? Math.max(0, list.findIndex((s) => s.id === place.id)) : list.length;
  const screen: Screen | undefined = place.kind === "screen" ? list[index] : undefined;

  const goNext = useCallback(
    (a: Answers, fromId: string) => {
      setError(null);
      setDir(1);
      if (isUnder18(a)) return setPlace({ kind: "under18" });
      const l = screens(a);
      const i = l.findIndex((s) => s.id === fromId);
      const next = l[i + 1];
      setPlace(next ? { kind: "screen", id: next.id } : { kind: "contact" });
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [],
  );

  const goBack = () => {
    setError(null);
    setDir(-1);
    if (advanceTimer.current) clearTimeout(advanceTimer.current);
    if (place.kind === "contact") return setPlace({ kind: "screen", id: list[list.length - 1].id });
    if (place.kind === "under18") return setPlace({ kind: "screen", id: "P1" });
    if (index === 0) return router.push("/");
    setPlace({ kind: "screen", id: list[index - 1].id });
  };

  const continueScreen = () => {
    if (!screen) return;
    const p = screenProblem(screen, answers);
    if (p) return setError(p);
    goNext(answers, screen.id);
  };

  /** Single-choice tap: save, then move on once every question on the screen is answered. */
  const pickSingle = (q: Question, id: string) => {
    if (!screen) return;
    const top = q.id === "P1" || q.id === "P2" || q.id === "P4" || q.id === "S2";
    const a: Answers = top ? { ...answers, [q.id]: id } : { ...answers, A: { ...answers.A, [q.id]: id } };
    setAnswers(a);
    setError(null);
    const onlySingles = screen.questions.every((x) => x.kind === "single");
    if (onlySingles && !screenProblem(screen, a)) {
      if (advanceTimer.current) clearTimeout(advanceTimer.current);
      const from = screen.id;
      advanceTimer.current = setTimeout(() => goNext(a, from), 260);
    }
  };

  const restart = () => {
    try {
      localStorage.removeItem(STORE);
    } catch {}
    const s = newSid();
    setSid(s);
    setAnswers({});
    setResumed(false);
    setPlace({ kind: "screen", id: "P1" });
    track(s, "start", { company, utm });
  };

  if (!ready) return <div className="glass-strong mx-auto h-96 w-full max-w-2xl animate-pulse rounded-[var(--radius-glass)]" aria-busy />;

  const stage = place.kind === "contact" ? "Your report" : place.kind === "under18" ? "About you" : (screen?.stage ?? "About you");
  const progress = place.kind === "contact" ? 1 : (index + 1) / (list.length + 1);

  return (
    <div className="mx-auto w-full max-w-2xl">
      <Progress stage={stage} progress={progress} />
      {resumed && place.kind === "screen" && index > 0 && (
        <p className="mb-3 text-center text-xs text-muted">
          Welcome back, your answers are saved.{" "}
          <button type="button" onClick={restart} className="underline underline-offset-2 hover:text-forest">
            Start over
          </button>
        </p>
      )}
      <div className="glass-strong relative overflow-hidden rounded-[var(--radius-glass)] px-5 py-7 sm:px-9 sm:py-9">
        <AnimatePresence mode="wait" custom={dir} initial={false}>
          <m.div
            key={placeKey}
            custom={dir}
            initial={{ opacity: 0, x: dir * 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: dir * -24 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            {place.kind === "under18" ? (
              <Under18 onBack={goBack} />
            ) : place.kind === "contact" ? (
              <ContactStep answers={answers} sid={sid} company={company} utm={utm} onBack={goBack} />
            ) : screen ? (
              <ScreenView
                screen={screen}
                answers={answers}
                setAnswers={(a) => {
                  setAnswers(a);
                  setError(null);
                }}
                company={index === 0 ? company : undefined}
                onPick={pickSingle}
                onSkipBody={() => {
                  const a = { ...answers, P3: { skip: true as const } };
                  setAnswers(a);
                  goNext(a, screen.id);
                }}
              />
            ) : null}
          </m.div>
        </AnimatePresence>

        {screen && place.kind === "screen" && (
          <div className="mt-7">
            {error && (
              <p role="alert" className="mb-3 text-center text-sm text-[#a3301e]">
                {error}
              </p>
            )}
            <div className="flex items-center justify-between gap-3">
              <Button variant="ghost" onClick={goBack} aria-label="Back">
                <ArrowLeft className="h-4 w-4" aria-hidden /> Back
              </Button>
              {screen.questions.some((q) => q.kind !== "single") || screenProblem(screen, answers) === null ? (
                <Button onClick={continueScreen}>
                  Continue <ArrowRight className="h-4 w-4" aria-hidden />
                </Button>
              ) : (
                <span className="text-xs text-muted">Tap an answer</span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Progress({ stage, progress }: { stage: string; progress: number }) {
  const current = STAGES.indexOf(stage as (typeof STAGES)[number]);
  return (
    <div className="mb-4 px-1">
      <div className="mb-2 flex items-baseline justify-between text-xs">
        <span className="font-medium uppercase tracking-[0.18em] text-teal-deep">{stage}</span>
        <span className="text-muted">{Math.round(progress * 100)}%</span>
      </div>
      <div className="flex gap-1.5" aria-hidden>
        {STAGES.map((s, i) => (
          <div key={s} className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/60">
            <div className={clsx("h-full rounded-full bg-forest transition-all duration-500", i < current ? "w-full" : i === current ? "w-1/2" : "w-0")} />
          </div>
        ))}
      </div>
      <div className="sr-only" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)} aria-label="Progress" />
    </div>
  );
}

function ScreenView({
  screen,
  answers,
  setAnswers,
  company,
  onPick,
  onSkipBody,
}: {
  screen: Screen;
  answers: Answers;
  setAnswers: (a: Answers) => void;
  company?: string;
  onPick: (q: Question, id: string) => void;
  onSkipBody: () => void;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const t = setTimeout(() => headingRef.current?.focus({ preventScroll: true }), 240);
    return () => clearTimeout(t);
  }, [screen.id]);

  return (
    <div className="flex flex-col gap-8">
      {company && <p className="rounded-2xl bg-sage/60 px-4 py-2.5 text-center text-xs text-forest">{EMPLOYER_NOTE}</p>}
      {screen.area && <p className="-mb-5 text-xs font-medium uppercase tracking-[0.18em] text-ember-deep">{AREA[screen.area].name}</p>}
      {screen.questions.map((q, i) => (
        <QuestionBlock
          key={q.id}
          q={q}
          answers={answers}
          setAnswers={setAnswers}
          onPick={onPick}
          onSkipBody={onSkipBody}
          headingRef={i === 0 ? headingRef : undefined}
          small={screen.questions.length > 1}
        />
      ))}
    </div>
  );
}

function QuestionBlock({
  q,
  answers,
  setAnswers,
  onPick,
  onSkipBody,
  headingRef,
  small,
}: {
  q: Question;
  answers: Answers;
  setAnswers: (a: Answers) => void;
  onPick: (q: Question, id: string) => void;
  onSkipBody: () => void;
  headingRef?: React.Ref<HTMLHeadingElement>;
  small: boolean;
}) {
  const hint = q.id === "N2" ? PROTEIN_EXAMPLES[dietOf(answers)] : q.hint;
  return (
    <fieldset>
      <legend className="contents">
        <h1 ref={headingRef} tabIndex={-1} className={clsx("font-display leading-tight text-forest outline-none", small ? "text-xl sm:text-2xl" : "text-2xl sm:text-[1.9rem]")}>
          {q.text}
        </h1>
      </legend>
      {hint && <p className="mt-2 text-sm text-muted">{hint}</p>}
      <div className="mt-5">
        {q.kind === "single" && <Single q={q} value={singleValue(answers, q.id)} onPick={(id) => onPick(q, id)} />}
        {q.kind === "multi" && <Multi q={q} answers={answers} setAnswers={setAnswers} />}
        {q.kind === "body" && <Body answers={answers} setAnswers={setAnswers} onSkip={onSkipBody} />}
      </div>
    </fieldset>
  );
}

const singleValue = (a: Answers, qid: string) => (qid === "P1" || qid === "P2" || qid === "P4" || qid === "S2" ? a[qid] : a.A?.[qid]);

function Single({ q, value, onPick }: { q: Question; value?: string; onPick: (id: string) => void }) {
  const grid = q.options.length > 4 && q.options.every((o) => o.label.length < 18);
  return (
    <div role="radiogroup" aria-label={q.text} className={clsx("grid gap-2.5", grid ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-1")}>
      {q.options.map((o) => {
        const on = value === o.id;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onPick(o.id)}
            className={clsx(
              "flex min-h-14 items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left text-[15px] transition",
              on ? "bg-forest text-white shadow-[0_10px_24px_-14px_rgba(18,41,31,0.7)]" : "bg-white/75 text-forest shadow-[inset_0_0_0_1px_rgba(18,41,31,0.08)] hover:bg-white",
            )}
          >
            <span>{o.label}</span>
            {on && <Check className="h-4 w-4 shrink-0" aria-hidden />}
          </button>
        );
      })}
    </div>
  );
}

/** Multi-select: S1, PR1, SU1 ({ids, other}), PR2 (ordered, up to 3) and the concern follow-ups (up to 2). */
function Multi({ q, answers, setAnswers }: { q: Question; answers: Answers; setAnswers: (a: Answers) => void }) {
  const area = q.id.startsWith("F-") ? q.id.slice(2) : null;
  const ordered = q.id === "PR2";
  const ids: string[] = area ? (answers.F?.[area] ?? []) : ordered ? (answers.PR2 ?? []) : (answers[q.id as "S1" | "PR1" | "SU1"]?.ids ?? []);
  const other = area || ordered ? undefined : answers[q.id as "S1" | "PR1" | "SU1"]?.other;
  const [note, setNote] = useState<string | null>(null);

  const write = (next: string[], text = other) => {
    setNote(null);
    if (area) return setAnswers({ ...answers, F: { ...answers.F, [area]: next } });
    if (ordered) return setAnswers({ ...answers, PR2: next });
    const key = q.id as "S1" | "PR1" | "SU1";
    setAnswers({ ...answers, [key]: { ids: next, ...(text !== undefined ? { other: text } : {}) } });
  };

  const toggle = (id: string) => {
    const opt = q.options.find((o) => o.id === id);
    if (ids.includes(id)) return write(ids.filter((x) => x !== id));
    if (opt?.exclusive) return write([id]);
    const kept = ids.filter((x) => !q.options.find((o) => o.id === x)?.exclusive);
    if (q.max && kept.length >= q.max) {
      setNote(`You can pick up to ${q.max}. Untick one to change it.`);
      return;
    }
    write([...kept, id]);
  };

  const typed = q.options.find((o) => o.text);
  return (
    <div>
      {ordered && <p className="-mt-2 mb-3 text-xs text-muted">Tap in order of importance: your first pick comes first in your report.</p>}
      <div className="flex flex-wrap gap-2">
        {q.options.map((o) => {
          const pos = ids.indexOf(o.id);
          const on = pos >= 0;
          return (
            <button
              key={o.id}
              type="button"
              role="checkbox"
              aria-checked={on}
              onClick={() => toggle(o.id)}
              className={clsx(
                "inline-flex min-h-11 items-center gap-2 rounded-full px-4 py-2 text-sm transition",
                on ? "bg-forest text-white" : "bg-white/75 text-forest shadow-[inset_0_0_0_1px_rgba(18,41,31,0.1)] hover:bg-white",
              )}
            >
              {on &&
                (ordered ? (
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white text-[11px] font-semibold text-forest">{pos + 1}</span>
                ) : (
                  <Check className="h-3.5 w-3.5" aria-hidden />
                ))}
              {o.label}
            </button>
          );
        })}
      </div>
      {typed && ids.includes(typed.id) && (
        <input
          type="text"
          autoFocus
          maxLength={200}
          value={other ?? ""}
          onChange={(e) => write(ids, e.target.value)}
          placeholder="Type it here"
          aria-label={typed.label}
          className="mt-3 h-12 w-full rounded-2xl bg-white/85 px-4 text-[15px] text-forest shadow-[inset_0_0_0_1px_rgba(18,41,31,0.12)] outline-none focus:shadow-[inset_0_0_0_2px_var(--color-teal)]"
        />
      )}
      {note && (
        <p role="status" className="mt-3 text-sm text-ember-deep">
          {note}
        </p>
      )}
      {q.max && !ordered && ids.length > 0 && <p className="mt-3 text-xs text-muted">{`${ids.length} of ${q.max} picked`}</p>}
    </div>
  );
}

/** P3: height and weight on one screen (cm or ft/in, kg); "Prefer not to say" hides BMI. */
function Body({ answers, setAnswers, onSkip }: { answers: Answers; setAnswers: (a: Answers) => void; onSkip: () => void }) {
  const given = answers.P3 && "heightCm" in answers.P3 ? answers.P3 : null;
  const [unit, setUnit] = useState<"cm" | "ft">("cm");
  const [cm, setCm] = useState(given ? String(given.heightCm) : "");
  const [ft, setFt] = useState(given ? String(Math.floor(given.heightCm / 30.48)) : "");
  const [inch, setInch] = useState(given ? String(Math.round((given.heightCm / 2.54) % 12)) : "");
  const [kg, setKg] = useState(given ? String(given.weightKg) : "");

  // Every edit writes a valid pair (or clears it), so Continue's check sees the latest values.
  useEffect(() => {
    const h = unit === "cm" ? Number(cm) : Number(ft) * 30.48 + Number(inch || 0) * 2.54;
    const w = Number(kg);
    const ok = h >= 90 && h <= 250 && w >= 25 && w <= 300;
    const next = ok ? { heightCm: Math.round(h * 10) / 10, weightKg: Math.round(w * 10) / 10 } : undefined;
    const cur = answers.P3;
    if (cur && "skip" in cur && !cm && !ft && !kg) return;
    if (JSON.stringify(next) !== JSON.stringify(cur)) setAnswers({ ...answers, P3: next });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unit, cm, ft, inch, kg]);

  const field = "h-12 w-full rounded-2xl bg-white/85 px-4 text-[15px] text-forest shadow-[inset_0_0_0_1px_rgba(18,41,31,0.12)] outline-none focus:shadow-[inset_0_0_0_2px_var(--color-teal)]";
  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-2 text-sm" role="group" aria-label="Height unit">
        {(["cm", "ft"] as const).map((u) => (
          <button
            key={u}
            type="button"
            aria-pressed={unit === u}
            onClick={() => setUnit(u)}
            className={clsx("rounded-full px-3.5 py-1.5", unit === u ? "bg-forest text-white" : "bg-white/70 text-forest")}
          >
            {u === "cm" ? "cm" : "feet and inches"}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        {unit === "cm" ? (
          <label className="text-sm text-muted">
            Height (cm)
            <input inputMode="decimal" className={clsx(field, "mt-1")} value={cm} onChange={(e) => setCm(e.target.value.replace(/[^\d.]/g, ""))} placeholder="e.g. 162" />
          </label>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <label className="text-sm text-muted">
              Feet
              <input inputMode="numeric" className={clsx(field, "mt-1")} value={ft} onChange={(e) => setFt(e.target.value.replace(/\D/g, ""))} placeholder="5" />
            </label>
            <label className="text-sm text-muted">
              Inches
              <input inputMode="numeric" className={clsx(field, "mt-1")} value={inch} onChange={(e) => setInch(e.target.value.replace(/\D/g, ""))} placeholder="4" />
            </label>
          </div>
        )}
        <label className="text-sm text-muted">
          Weight (kg)
          <input inputMode="decimal" className={clsx(field, "mt-1")} value={kg} onChange={(e) => setKg(e.target.value.replace(/[^\d.]/g, ""))} placeholder="e.g. 62" />
        </label>
      </div>
      <button type="button" onClick={onSkip} className="self-start text-sm text-teal-deep underline underline-offset-2 hover:text-forest">
        Prefer not to say
      </button>
    </div>
  );
}

function Under18({ onBack }: { onBack: () => void }) {
  const router = useRouter();
  return (
    <div className="py-6 text-center">
      <h1 className="font-display text-2xl text-forest">Thank you for your interest</h1>
      <p className="mx-auto mt-3 max-w-md text-[15px] leading-relaxed text-muted">{UNDER_18_MESSAGE}</p>
      <div className="mt-7 flex justify-center gap-3">
        <Button variant="ghost" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" aria-hidden /> Change my age
        </Button>
        <Button variant="glass" onClick={() => router.push("/")}>
          Back to home
        </Button>
      </div>
    </div>
  );
}

/** The 10-digit Indian mobile number typed next to the fixed +91 (also accepts a pasted +91, 91 or 0 in front). */
export function indianMobile(raw: string): string | null {
  let d = raw.replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  else if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

type SubmitResult = { ok: true; kind: "created"; token: string } | { ok: true; kind: "limited"; token: string; message: string };

/** "Your report is ready. Where should we send it?" (Frozen Spec), with the two consent ticks (Data, Consent and Delivery v1). */
function ContactStep({ answers, sid, company, utm, onBack }: { answers: Answers; sid: string; company?: string; utm?: Utm; onBack: () => void }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  // Change list: the report tick starts ticked; "See my report" stays inactive while it is unticked.
  const [tick1, setTick1] = useState(true);
  const [tick2, setTick2] = useState(false);
  const [hp, setHp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const [limited, setLimited] = useState<{ token: string; message: string } | null>(null);
  const human = useHumanCheck("report");

  async function submit(e: React.FormEvent, accept?: string) {
    e.preventDefault();
    if (!tick1) return setError("Please tick the first box to get your report.");
    const address = (accept ?? email).trim();
    if (!name.trim()) return setError("Please enter your name.");
    const mobile = indianMobile(phone);
    if (!mobile) return setError("Please enter a valid 10-digit mobile number.");
    if (!/^\S+@\S+\.\S+$/.test(address)) return setError("Please enter a valid email address.");
    const fix = suggestEmail(address);
    if (fix && !accept && suggestion !== fix) {
      setSuggestion(fix);
      return;
    }
    if (!human.ready) return setError("Just a moment, we're checking you're human…");
    setBusy(true);
    setError(null);
    try {
      const r = await api<SubmitResult>("/api/std/submit", {
        method: "POST",
        body: JSON.stringify({
          answers,
          contact: { name: name.trim(), phone: `+91${mobile}`, email: address },
          consent: { report: true, marketing: tick2 },
          ...(utm ? { utm } : {}),
          ...(company ? { company } : {}),
          sid,
          hp,
          human: human.token ?? undefined,
        }),
      });
      track(sid, "submit", { company, utm, ...who(answers) });
      try {
        localStorage.removeItem(STORE);
      } catch {}
      if (r.kind === "limited") {
        setLimited({ token: r.token, message: r.message });
        setBusy(false);
        return;
      }
      router.push(`/report/${r.token}`);
    } catch (err) {
      human.reset();
      setBusy(false);
      setError(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
    }
  }

  if (limited) {
    return (
      <div className="py-4 text-center">
        <h1 className="font-display text-2xl text-forest">You already have a recent report</h1>
        <p className="mx-auto mt-3 max-w-md text-[15px] leading-relaxed text-muted">{limited.message}</p>
        <Button className="mt-6" onClick={() => router.push(`/report/${limited.token}`)}>
          See my latest report <ArrowRight className="h-4 w-4" aria-hidden />
        </Button>
      </div>
    );
  }

  const field = "mt-1 h-12 w-full rounded-2xl bg-white/85 px-4 text-[15px] text-forest shadow-[inset_0_0_0_1px_rgba(18,41,31,0.12)] outline-none focus:shadow-[inset_0_0_0_2px_var(--color-teal)]";
  const areas = pickedAreas(answers).length + (asksPR2(answers) ? 0 : 0);
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <div>
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-ember-deep">All done</p>
        <h1 className="mt-2 font-display text-2xl leading-tight text-forest sm:text-[1.9rem]">Your report is ready. Where should we send it?</h1>
        <p className="mt-2 text-sm text-muted">
          {`Your Wellness Score, six pillars${areas ? " and a plan for your focus areas" : ""}, on screen now and as a PDF on WhatsApp and email.`}
        </p>
      </div>
      <label className="text-sm text-muted">
        Your name
        <input className={field} value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" maxLength={80} />
      </label>
      <label className="text-sm text-muted">
        WhatsApp number
        <span className="mt-1 flex h-12 w-full items-center rounded-2xl bg-white/85 text-[15px] text-forest shadow-[inset_0_0_0_1px_rgba(18,41,31,0.12)] focus-within:shadow-[inset_0_0_0_2px_var(--color-teal)]">
          <span className="flex h-full items-center border-r border-forest/10 px-4 font-medium text-forest" aria-hidden>
            +91
          </span>
          <input
            className="h-full min-w-0 flex-1 rounded-r-2xl bg-transparent px-3 outline-none"
            value={phone}
            onChange={(e) => setPhone(e.target.value.replace(/[^\d\s+-]/g, ""))}
            inputMode="numeric"
            autoComplete="tel-national"
            placeholder="98765 43210"
            maxLength={16}
            aria-label="WhatsApp number, India (+91)"
          />
        </span>
      </label>
      <label className="text-sm text-muted">
        Email
        <input
          className={field}
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setSuggestion(null);
          }}
          type="email"
          inputMode="email"
          autoComplete="email"
          maxLength={200}
        />
      </label>
      {suggestion && (
        <p className="text-sm text-forest">
          Did you mean{" "}
          <button
            type="button"
            className="font-medium underline underline-offset-2"
            onClick={(e) => {
              setEmail(suggestion);
              void submit(e as unknown as React.FormEvent, suggestion);
            }}
          >
            {suggestion}
          </button>
          ?{" "}
          <button type="button" className="text-muted underline underline-offset-2" onClick={(e) => void submit(e as unknown as React.FormEvent, email.trim())}>
            No, keep it
          </button>
        </p>
      )}
      <p className="rounded-2xl bg-white/60 px-4 py-3 text-xs leading-relaxed text-muted">
        {CONTACT_NOTICE}{" "}
        <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-forest">
          Privacy notice
        </a>
      </p>
      <label className="flex cursor-pointer items-start gap-3 text-sm text-forest">
        <input
          type="checkbox"
          checked={tick1}
          onChange={(e) => {
            setTick1(e.target.checked);
            if (e.target.checked) setError(null);
          }}
          className="mt-0.5 h-5 w-5 shrink-0 accent-[#12291f]"
          required
        />
        <span>
          {TICK_REPORT} <span className="text-muted">(required)</span>
        </span>
      </label>
      <label className="flex cursor-pointer items-start gap-3 text-sm text-forest">
        <input type="checkbox" checked={tick2} onChange={(e) => setTick2(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#12291f]" />
        <span>
          {TICK_MARKETING} <span className="text-muted">(optional)</span>
        </span>
      </label>
      <Honeypot value={hp} onChange={setHp} />
      {human.widget}
      {error && (
        <p role="alert" className="text-center text-sm text-[#a3301e]">
          {error}
        </p>
      )}
      <div className="mt-2 flex items-center justify-between gap-3">
        <Button type="button" variant="ghost" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" aria-hidden /> Back
        </Button>
        {/* Looks inactive until the first box is ticked, but a tap still explains why. */}
        <Button type="submit" loading={busy} aria-disabled={!tick1} className={tick1 ? undefined : "cursor-not-allowed opacity-45"}>
          <Lock className="h-4 w-4" aria-hidden /> See my report
        </Button>
      </div>
    </form>
  );
}
