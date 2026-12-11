"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, m, useIsPresent, useReducedMotion } from "motion/react";
import { ArrowLeft, Check, CheckCircle2, Circle, HeartPulse, Lightbulb, Printer, ShieldCheck, Sparkles, TrendingUp } from "lucide-react";
import clsx from "clsx";
import { AREA_ICON } from "@/components/icons";
import type { AnswerInput } from "@/engine";
import type { FlowState, ReportSoFar, Stage, View } from "@/flow/state";
import { api, ApiError, type StateResponse } from "@/lib/client";
import { Button } from "@/components/ui/Button";
import { QuestionCard } from "./QuestionCard";

/**
 * The question player. The server decides what comes next; this component
 * renders it with direction-aware transitions, handles Back (re-shows earlier
 * answers pre-filled) and Edit-from-summary (`/q?edit=<key>`).
 */
export function Player({ initialState, assisted }: { initialState?: FlowState; assisted?: { input: "text" | "chips" } }) {
  const router = useRouter();
  const params = useSearchParams();
  const editKey = params.get("edit");
  const reduce = useReducedMotion();

  // Server-rendered first view (no skeleton, no extra round-trip).
  const [state, setState] = useState<FlowState | null>(initialState ?? null);
  const usedInitial = useRef(Boolean(initialState));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [fatal, setFatal] = useState<string | null>(null);
  // What to show above the next card: the assistant's reading of a typed answer and/or a "Did you know?" insight.
  const [ack, setAck] = useState<{ text: string; understood: string[]; insight?: string } | null>(null);
  const [clarify, setClarify] = useState<string | null>(null);
  // Typed answers the assistant couldn't place on the current question (after one, the tiles are highlighted).
  const [misses, setMisses] = useState(0);

  // Browser history: each question gets its own entry (/q?q=<key>), so the
  // browser / Android Back button steps to the previous question instead of
  // leaving the assessment. `depth` counts entries we pushed in this visit.
  const qParam = params.get("q");
  const depth = useRef(0);
  const syncUrl = useCallback((s: FlowState | null, mode: "push" | "replace") => {
    if (!s || s.view.kind !== "question") return;
    const url = new URL(window.location.href);
    url.searchParams.set("q", s.view.question.key);
    if (url.href === window.location.href) return;
    if (mode === "push") {
      window.history.pushState(null, "", url);
      depth.current++;
    } else {
      window.history.replaceState(null, "", url);
    }
  }, []);

  const handleError = useCallback(
    (e: unknown) => {
      if (e instanceof ApiError && (e.code === "NO_SESSION" || e.code === "SUBMITTED")) {
        router.replace("/");
        return;
      }
      if (e instanceof ApiError && e.code === "STALE") {
        // Another tab changed the answers: show where things really stand.
        api<StateResponse>("/api/session")
          .then((r) => (r.state ? setState(r.state) : router.replace("/")))
          .catch(() => {});
        setError(null);
        return;
      }
      setError(e instanceof ApiError ? e.message : "Something went wrong. Please try again.");
    },
    [router],
  );

  // Initial load: the question in the URL (refresh), a question to edit, or the frontier.
  useEffect(() => {
    if (usedInitial.current && initialState) {
      // The server already rendered the right question; just record it in the URL.
      usedInitial.current = false;
      syncUrl(initialState, "replace");
      return;
    }
    let cancelled = false;
    const wanted = editKey ?? new URLSearchParams(window.location.search).get("q");
    const load = wanted
      ? api<StateResponse>(`/api/question?key=${encodeURIComponent(wanted)}`).catch(() => api<StateResponse>("/api/session"))
      : api<StateResponse>("/api/session");
    load
      .then((r) => {
        if (cancelled) return;
        if (!r.state) router.replace("/");
        else {
          setState(r.state);
          syncUrl(r.state, "replace");
        }
      })
      .catch((e) => {
        if (cancelled) return;
        if (e instanceof ApiError && e.code === "NO_SESSION") router.replace("/");
        else setFatal(e instanceof ApiError ? e.message : "We couldn't load your assessment.");
      });
    return () => {
      cancelled = true;
    };
    // syncUrl is stable; load once per edit target. initialState is read once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editKey, router, syncUrl]);

  // Browser Back / Forward changed ?q= → show that question.
  useEffect(() => {
    if (!state || !qParam) return;
    const v = state.view;
    if (v.kind === "question" && v.question.key === qParam) return;
    const from = v.kind === "question" ? state.path.indexOf(v.question.key) : state.path.length;
    const to = state.path.indexOf(qParam);
    const goingBack = to !== -1 && (from === -1 || to < from);
    if (goingBack) depth.current = Math.max(0, depth.current - 1);
    let cancelled = false;
    api<StateResponse>(`/api/question?key=${encodeURIComponent(qParam)}`)
      .then((r) => {
        if (cancelled || !r.state) return;
        setDirection(goingBack ? -1 : 1);
        setState(r.state);
      })
      .catch(() =>
        api<StateResponse>("/api/session").then((r) => {
          if (cancelled || !r.state) return;
          setState(r.state);
          syncUrl(r.state, "replace");
        }),
      )
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // Only react to URL changes; `state` is read as of that change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qParam]);

  // Finished → summary.
  useEffect(() => {
    if (state?.view.kind === "complete") router.replace("/summary");
  }, [state, router]);

  /** Save one answer, or every answer on a shared card (`items`). */
  async function submit(input: AnswerInput, items?: { key: string; input: AnswerInput }[]) {
    if (!state || state.view.kind !== "question" || busy) return;
    setBusy(true);
    setError(null);
    setAck(null);
    setClarify(null);
    try {
      const r = await api<StateResponse>("/api/answer", {
        method: "POST",
        body: JSON.stringify(items ? { answers: items } : { key: state.view.question.key, input }),
      });
      setDirection(1);
      setMisses(0);
      if (r.insight) setAck({ text: "", understood: [], insight: r.insight });
      // Editing from the summary returns there once the branch is settled.
      if (editKey && r.state?.view.kind !== "stopped" && isAnsweredQuestion(r.state)) router.replace("/summary");
      else {
        setState(r.state);
        syncUrl(r.state, "push");
      }
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(false);
    }
  }

  /** Assisted mode: the user answered in their own words. */
  async function freeText(text: string) {
    if (!state || state.view.kind !== "question" || busy) return;
    setBusy(true);
    setError(null);
    setClarify(null);
    try {
      const r = await api<{ state?: FlowState; ack?: string; understood?: string[]; clarify?: string; insight?: string }>("/api/assist", {
        method: "POST",
        body: JSON.stringify({ key: state.view.question.key, text }),
      });
      if (r.clarify || !r.state) {
        setClarify(r.clarify ?? "Could you say that a little differently?");
        setMisses((n) => n + 1);
        return;
      }
      setDirection(1);
      setMisses(0);
      setAck({ text: r.ack ?? "", understood: r.understood ?? [], insight: r.insight });
      if (editKey && r.state.view.kind !== "stopped" && isAnsweredQuestion(r.state)) router.replace("/summary");
      else {
        setState(r.state);
        syncUrl(r.state, "push");
      }
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(false);
    }
  }

  async function back() {
    const key = state && "backKey" in state.view ? state.view.backKey : undefined;
    if (!key || busy) return;
    // Keep the in-app arrow and the browser's Back button in step: if we
    // pushed the entry we're on, go back through history (the ?q= effect loads it).
    if (depth.current > 0 && state?.view.kind === "question") {
      window.history.back();
      return;
    }
    setBusy(true);
    setError(null);
    setAck(null);
    setClarify(null);
    setMisses(0);
    try {
      const r = await api<StateResponse>(`/api/question?key=${encodeURIComponent(key)}`);
      setDirection(-1);
      setState(r.state);
      syncUrl(r.state, "replace");
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(false);
    }
  }

  // When a stage is completed (moving forward), say so briefly — and flag the last stretch.
  const stageView = state?.view;
  const stageIdx = stageView?.kind === "question" ? (stageView.stages?.findIndex((st) => st.state === "current") ?? -1) : -1;
  const prevStage = useRef(stageIdx);
  const [stageNote, setStageNote] = useState<string | null>(null);
  useEffect(() => {
    const prev = prevStage.current;
    prevStage.current = stageIdx;
    if (stageView?.kind !== "question" || !stageView.stages || stageIdx <= prev || prev < 0) return;
    const done = stageView.stages[prev]?.label;
    const next = stageView.stages[stageIdx]?.label;
    const last = stageIdx === stageView.stages.length - 1;
    setStageNote(last ? `${done} done — last section, almost there.` : `${done} done — next: ${next?.toLowerCase()}.`);
    const t = setTimeout(() => setStageNote(null), 3200);
    return () => clearTimeout(t);
  }, [stageIdx, stageView]);

  // Live picks on the current multi-choice card (priorities → live time estimate).
  const [draft, setDraft] = useState<{ key: string; values: string[] } | null>(null);
  const draftKey = stageView?.kind === "question" ? stageView.question.key : null;
  const onDraft = useCallback((values: string[]) => draftKey && setDraft({ key: draftKey, values }), [draftKey]);

  if (fatal) {
    return (
      <Shell>
        <div className="glass rounded-[var(--radius-glass)] p-10 text-center">
          <p className="text-forest">{fatal}</p>
          <Button className="mt-6" onClick={() => location.reload()}>
            Try again
          </Button>
        </div>
      </Shell>
    );
  }

  const view = state?.view;
  const progress = view?.kind === "question" ? view.progress : view?.kind === "stopped" ? 1 : 0;
  const backKey = view && "backKey" in view ? view.backKey : undefined;

  const offset = reduce ? 0 : 40;


  return (
    <Shell aside={view?.kind === "question" && view.report ? <ReportPanel report={view.report} /> : <ProfilePanel view={view ?? null} />}>
      <div className="mb-4 flex items-start gap-4">
        <button
          type="button"
          onClick={back}
          disabled={!backKey || busy}
          aria-label="Previous question"
          className="glass mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-forest transition-opacity disabled:opacity-0"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
        </button>
        <div className="min-w-0 flex-1" role="progressbar" aria-label="Assessment progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
          {view?.kind === "question" && view.stages ? (
            <StageProgress stages={view.stages} timeLeft={timeLeft(view, draft?.key === view.question.key ? draft.values : [])} />
          ) : (
            <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/50">
              <m.div className="h-full rounded-full bg-gradient-to-r from-teal to-forest" initial={false} animate={{ width: `${Math.max(4, progress * 100)}%` }} />
            </div>
          )}
        </div>
      </div>

      {/* A soft note when a stage is finished (goal gradient: show how close the end is). */}
      <AnimatePresence>
        {stageNote && (
          <m.p
            key={stageNote}
            role="status"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="mb-3 flex items-center gap-2 rounded-2xl bg-sage/60 px-4 py-2 text-[13px] text-forest"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-deep" aria-hidden /> {stageNote}
          </m.p>
        )}
      </AnimatePresence>

      {/* Phones: the report so far, as one compact line. */}
      {view?.kind === "question" && view.report && (view.report.priorities.length > 0 || view.report.score.done > 0) && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5 text-xs text-muted lg:hidden" aria-label="Your report so far">
          <span className="font-medium text-forest">Your report:</span>
          {view.report.priorities.map((p) => (
            <span key={p.key} className={clsx("inline-flex items-center gap-1 rounded-full px-2.5 py-1", p.done ? "bg-sage/70 text-forest" : "bg-white/70 text-muted")}>
              {p.done ? <Check className="h-3 w-3 text-teal-deep" aria-hidden /> : <Circle className="h-2.5 w-2.5" aria-hidden />} {p.name}
              <span className="sr-only">{p.done ? " (done)" : " (to come)"}</span>
            </span>
          ))}
          <span className="inline-flex items-center rounded-full bg-white/70 px-2.5 py-1 text-forest">
            Health score {view.report.score.done}/{view.report.score.total}
          </span>
        </div>
      )}

      {/* Phones: the forming profile as a row of chips (older knowledge bases). */}
      {view?.kind === "question" && view.profile && view.profile.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5 text-xs text-muted lg:hidden" aria-label="Your profile so far">
          <TrendingUp className="h-3.5 w-3.5 text-teal-deep" aria-hidden /> Forming:
          {view.profile.map((a) => {
            const Icon = AREA_ICON[a.key] ?? TrendingUp;
            return (
              <span key={a.key} className="inline-flex items-center gap-1 rounded-full bg-white/70 px-2.5 py-1 text-forest">
                <Icon className="h-3 w-3 text-teal-deep" aria-hidden /> {a.name}
              </span>
            );
          })}
        </div>
      )}

      <AnimatePresence>
        {ack && view?.kind === "question" && (ack.text || ack.understood.length > 0 || ack.insight) && (
          <m.div
            key={ack.understood.join("|") + ack.text + (ack.insight ?? "")}
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            role="status"
            className="glass mb-3 space-y-1 rounded-2xl px-4 py-2.5 text-[13px] leading-snug text-forest"
          >
            {(ack.text || ack.understood.length > 0) && (
              <p className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-deep" aria-hidden />
                <span>
                  {ack.text && <span className="mr-1">{ack.text}</span>}
                  {ack.understood.length > 0 && <span className="text-muted">Noted: {ack.understood.join(" · ")}</span>}
                </span>
              </p>
            )}
            {ack.insight && (
              <m.p
                initial={reduce ? false : { rotateX: -80, opacity: 0 }}
                animate={{ rotateX: 0, opacity: 1 }}
                transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                style={{ transformPerspective: 600, transformOrigin: "top center" }}
                className="flex items-start gap-3"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#fdf0e3]">
                  <Lightbulb className="h-4 w-4 text-ember-deep" aria-hidden />
                </span>
                <span className="pt-1">{ack.insight}</span>
              </m.p>
            )}
          </m.div>
        )}
      </AnimatePresence>

      <div className="glass-strong relative overflow-clip rounded-[var(--radius-glass)] px-5 py-7 sm:px-10 sm:py-9">
        {!view ? (
          <Skeleton />
        ) : (
          // popLayout: the new card appears at once while the old one fades away (no waiting for it to leave).
          <AnimatePresence mode="popLayout" initial={false} custom={direction}>
            <m.div
              key={viewKey(view)}
              custom={direction}
              initial={{ opacity: 0, y: offset * direction * 0.5, filter: reduce ? "none" : "blur(6px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={{ opacity: 0, y: -offset * direction * 0.5, filter: reduce ? "none" : "blur(6px)" }}
              // Quick swap: the old card leaves and the new one arrives in ~0.3 s in total.
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            >
              <InertWhenLeaving>
              {view.kind === "question" && (
                <QuestionCard
                  question={view.question}
                  answer={view.answer}
                  busy={busy}
                  error={error}
                  onSubmit={submit}
                  onSubmitMany={(items) => submit(items[0].input, items)}
                  onDraft={view.question.adds ? onDraft : undefined}
                  assist={
                    assisted
                      ? {
                          // "Own words only" still reveals the tiles after two misunderstandings, so nobody gets stuck.
                          showOptions: assisted.input === "chips" || misses >= 2,
                          highlightOptions: misses >= 1,
                          clarify,
                          onText: freeText,
                        }
                      : undefined
                  }
                />
              )}
              {view.kind === "stopped" && <StopScreen title={view.title} message={view.message} />}
              {view.kind === "complete" && <Skeleton />}
              </InertWhenLeaving>
            </m.div>
          </AnimatePresence>
        )}
      </div>
      {view?.kind === "question" && (
        <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-xs text-muted">
          {assisted ? (
            <>
              <Sparkles className="h-3.5 w-3.5 text-teal-deep" aria-hidden /> Tap an answer or type it in your own words. Your answers save automatically.
            </>
          ) : (
            <>
              <ShieldCheck className="h-3.5 w-3.5 text-teal-deep" aria-hidden /> Your answers save automatically — you can leave and pick up where you left off.
            </>
          )}
        </p>
      )}
    </Shell>
  );
}


/**
 * "About 2 min left" from the estimated questions still to come (~9 s each),
 * with a halfway cheer. On the priorities card it updates as options are
 * ticked (each adds its own follow-up questions).
 */
function timeLeft(view: Extract<View, { kind: "question" }>, picks: string[] = []): string {
  if (typeof view.remaining !== "number") return "Changing an earlier answer";
  const extra = picks.reduce((n, v) => n + (view.question.adds?.[v] ?? 0), 0);
  const remaining = view.remaining + extra;
  if (remaining === 0) return "Last question";
  const secs = (remaining + 1) * 9;
  const time = secs < 50 ? "under a minute left" : `about ${Math.round(secs / 60)} min left`;
  return view.progress >= 0.45 && view.progress < 0.6 ? `Halfway there · ${time}` : time.charAt(0).toUpperCase() + time.slice(1);
}

const viewKey = (v: View) => (v.kind === "question" ? `q:${v.question.key}` : v.kind);

/** After an edit, true when the server sent us to an already-answered question or the end. */
function isAnsweredQuestion(state: FlowState | null): boolean {
  if (!state) return false;
  if (state.view.kind === "complete") return true;
  return state.view.kind === "question" && Boolean(state.view.answer);
}

function Shell({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-4xl lg:grid lg:max-w-6xl lg:grid-cols-[minmax(0,1fr)_15rem] lg:gap-8">
      <div className="min-w-0">{children}</div>
      {aside && <aside className="hidden lg:block">{aside}</aside>}
    </div>
  );
}

/** Four stages, each filling as it's answered; done stages show a check. */
function StageProgress({ stages, timeLeft }: { stages: Stage[]; timeLeft: string }) {
  return (
    <div>
      <ol className="grid grid-cols-4 gap-1.5">
        {stages.map((s) => (
          <li key={s.key} className="min-w-0">
            <div className="h-1.5 overflow-hidden rounded-full bg-white/60">
              <m.div
                className="h-full rounded-full bg-gradient-to-r from-teal to-forest"
                initial={false}
                animate={{ width: `${s.state === "done" ? 100 : s.state === "current" ? Math.max(6, s.fraction * 100) : 0}%` }}
                transition={{ type: "spring", stiffness: 140, damping: 24 }}
              />
            </div>
            <p
              className={clsx(
                "mt-1.5 flex items-center gap-1 truncate text-[11px]",
                s.state === "current" ? "font-medium text-forest" : s.state === "done" ? "text-teal-deep" : "text-muted/70",
                s.state !== "current" && "max-sm:sr-only",
              )}
            >
              {s.state === "done" && <Check className="h-3 w-3 shrink-0" aria-hidden />}
              <span className="truncate">{s.label}</span>
            </p>
          </li>
        ))}
      </ol>
      <p className="mt-1 text-right text-[11px] tabular-nums text-muted">
        {(() => {
          const i = stages.findIndex((s) => s.state === "current");
          return i >= 0 ? <span className="sr-only">{`Stage ${i + 1} of ${stages.length}: ${stages[i].label}. `}</span> : null;
        })()}
        {timeLeft}
      </p>
    </div>
  );
}

/** One line of the report panel: done (tick) or still to come (circle). */
function Row({ done, children }: { done: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2 text-sm">
      {done ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-deep" aria-hidden /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted/50" aria-hidden />}
      <span className={done ? "text-forest" : "text-muted"}>
        {children}
        <span className="sr-only">{done ? " (done)" : " (to come)"}</span>
      </span>
    </li>
  );
}

/**
 * Desktop side panel (concern-based assessment): the report filling in as the
 * person answers, so it's clear where each answer goes.
 */
function ReportPanel({ report }: { report: ReportSoFar }) {
  const { score } = report;
  return (
    <div className="glass sticky top-6 rounded-[var(--radius-glass)] p-5">
      <p className="text-xs font-medium uppercase tracking-[0.18em] text-teal-deep">Your report so far</p>
      <p className="mt-1 text-xs text-muted">Each answer fills in a part of it.</p>

      <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.12em] text-forest">1 · Health score</p>
      <div className="mt-2 flex items-center gap-2">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/70" aria-hidden>
          <m.div className="h-full rounded-full bg-teal" initial={false} animate={{ width: `${(score.done / score.total) * 100}%` }} transition={{ type: "spring", stiffness: 120, damping: 22 }} />
        </div>
        <span className="text-xs tabular-nums text-muted">
          {score.done} of {score.total} parts
        </span>
      </div>
      <ul className="mt-2 space-y-1.5">
        <Row done={report.bmi}>BMI</Row>
      </ul>

      <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.12em] text-forest">2–4 · Your priorities</p>
      {report.priorities.length ? (
        <ul className="mt-2 space-y-1.5">
          {report.priorities.map((p) => (
            <Row key={p.key} done={p.done}>
              {p.name}
            </Row>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-muted">Foods, habits, supplements and COMPLETE+ for what you pick.</p>
      )}

      <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.12em] text-forest">Safety</p>
      <ul className="mt-2 space-y-1.5">
        <Row done={report.safety}>Safety check</Row>
      </ul>
    </div>
  );
}

/** Desktop side panel: the person's profile forming as they answer (investment + curiosity). */
function ProfilePanel({ view }: { view: View | null }) {
  const profile = view?.kind === "question" ? view.profile : undefined;
  const answered = view?.kind === "question" ? view.answered : undefined;
  return (
    <div className="glass sticky top-6 rounded-[var(--radius-glass)] p-5">
      <p className="text-xs font-medium uppercase tracking-[0.18em] text-teal-deep">Your profile</p>
      <p className="mt-1 text-xs text-muted">{profile?.length ? "Forming as you answer" : "Appears as you answer"}</p>
      {profile && profile.length > 0 ? (
        <ul className="mt-4 space-y-3">
          {profile.map((a) => {
            const Icon = AREA_ICON[a.key] ?? TrendingUp;
            return (
              <li key={a.key}>
                <m.div layout="position" className="flex items-center gap-2 text-sm text-forest">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-sage/70">
                    <Icon className="h-3.5 w-3.5" aria-hidden />
                  </span>
                  <span className="truncate">{a.name}</span>
                </m.div>
                <div className="ml-9 mt-1.5 h-1 overflow-hidden rounded-full bg-white/70" aria-hidden>
                  <m.div className="h-full rounded-full bg-teal" initial={{ width: 0 }} animate={{ width: `${Math.max(8, a.strength * 100)}%` }} transition={{ type: "spring", stiffness: 120, damping: 22 }} />
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <ul className="mt-4 space-y-3" aria-hidden>
          {[0, 1, 2].map((i) => (
            <li key={i} className="flex items-center gap-2">
              <span className="h-7 w-7 rounded-xl bg-white/60" />
              <span className="h-2.5 flex-1 rounded-full bg-white/60" />
            </li>
          ))}
        </ul>
      )}
      {typeof answered === "number" && answered > 0 && (
        <p className="mt-5 border-t border-line/50 pt-3 text-xs text-muted">
          <strong className="font-medium text-forest tabular-nums">{answered}</strong> answer{answered === 1 ? "" : "s"} so far — your report gets more personal with each one.
        </p>
      )}
    </div>
  );
}

function Skeleton() {
  return (
    <div aria-busy className="animate-pulse space-y-4">
      <div className="mx-auto h-9 w-3/4 rounded-xl bg-white/60" />
      <div className="mx-auto h-4 w-1/3 rounded bg-white/50" />
      <div className="space-y-3 pt-6">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-14 rounded-2xl bg-white/50" />
        ))}
      </div>
    </div>
  );
}

function StopScreen({ title, message }: { title: string; message: string }) {
  return (
    <div className="text-center">
      <m.div
        initial={{ scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 260, damping: 20 }}
        className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-sage"
      >
        <HeartPulse className="h-6 w-6 text-forest" aria-hidden />
      </m.div>
      <h1 className="mt-6 text-balance font-display text-[2rem] leading-tight text-forest sm:text-4xl">{title}</h1>
      <p className="mx-auto mt-4 max-w-md text-[15px] leading-relaxed text-muted">{message}</p>
      <p className="mx-auto mt-6 max-w-md text-[13px] text-muted">
        Made a mistake? Use the back arrow above to change your answer.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3 print:hidden">
        <button
          type="button"
          onClick={() => window.print()}
          className="glass inline-flex h-11 items-center gap-2 rounded-full px-5 text-sm text-forest hover:bg-white/80"
        >
          <Printer className="h-4 w-4 text-teal-deep" aria-hidden /> Save this note for your doctor
        </button>
        <a href="https://fuyl.in" className="text-sm font-medium text-teal-deep underline-offset-4 hover:underline">
          Visit fuyl.in
        </a>
      </div>
    </div>
  );
}

/**
 * The outgoing card fades out while the next one appears; while it leaves it's
 * inert (can't be clicked, focused or read out), so only the new card is live.
 */
function InertWhenLeaving({ children }: { children: React.ReactNode }) {
  const present = useIsPresent();
  return (
    <div inert={!present} aria-hidden={present ? undefined : true}>
      {children}
    </div>
  );
}
