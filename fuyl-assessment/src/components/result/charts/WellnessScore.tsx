"use client";

import { useId, useState } from "react";
import { m, useReducedMotion } from "motion/react";
import clsx from "clsx";
import type { AssessmentResult } from "@/engine";
import { CountUp } from "./CountUp";
import { COVERAGE, TRACK } from "./palette";

type Wellness = NonNullable<AssessmentResult["wellness"]>;

/** Pillar bars: colour by range so a glance shows what's fine and what needs care (the number is always shown too). */
export const PILLAR_RANGES = [
  { min: 75, label: "Doing well", range: "75–100", color: "#2e8b57" },
  { min: 60, label: "Could be better", range: "60–74", color: "#e08a1e" },
  { min: 0, label: "Needs attention", range: "below 60", color: "#d0533a" },
] as const;
const pillarRange = (score: number) => PILLAR_RANGES.find((r) => score >= r.min) ?? PILLAR_RANGES[2];

/** Fill colour steps with the score (one hue, light → dark = better). */
const scoreColor = (score: number) => (score >= 85 ? COVERAGE[3] : score >= 70 ? COVERAGE[2] : score >= 50 ? COVERAGE[1] : COVERAGE[0]);

/** A simple standing human figure in a 100 × 210 box (head + one body outline). */
const BODY_PATH =
  "M43 36 L57 36 C66 37 76 40 80 46 C83 50 84 56 85 64 L88 104 C89 110 82 112 80 107 L73 62 L70 114 " +
  "C70 118 70 120 69 124 L67 198 C67 205 55 205 55 198 L53 132 C52.5 128 47.5 128 47 132 L45 198 " +
  "C45 205 33 205 33 198 L31 124 C30 120 30 118 30 114 L27 62 L20 107 C18 112 11 110 12 104 L15 64 " +
  "C16 56 17 50 20 46 C24 40 34 37 43 36 Z";

function BodyShape() {
  return (
    <>
      <circle cx="50" cy="19" r="14" />
      <path d={BODY_PATH} />
    </>
  );
}

/** Where each pillar "lives" on the body (nutrition = the whole body). */
type Region = "head" | "chest" | "stomach" | "legs" | "body";
const PILLAR_REGION: Record<string, Region> = { mind: "head", sleep: "head", immunity: "chest", digestion: "stomach", activity: "legs", nutrition: "body" };
const REGION_SHAPE: Record<Exclude<Region, "body">, React.ReactNode> = {
  head: <circle cx="50" cy="19" r="15" />,
  chest: <rect x="20" y="38" width="60" height="40" />,
  stomach: <rect x="26" y="78" width="48" height="37" />,
  legs: <rect x="26" y="115" width="48" height="92" />,
};
const REGION_LABEL: Record<Region, string> = { head: "Head", chest: "Chest", stomach: "Stomach", legs: "Legs", body: "Whole body" };

/** A wide wave (two periods of 100 units) that drifts sideways at the liquid surface. */
const WAVE = "M0 4 Q12.5 0 25 4 T50 4 T75 4 T100 4 T125 4 T150 4 T175 4 T200 4 V230 H0 Z";

/**
 * The overall wellness score (0–100, higher = doing better) as a human body
 * filled with liquid up to the score — the level rises as the number counts
 * up, with a calm wave at the surface. Each pillar is linked to a part of the
 * body: hover or tap a bar to light it up on the figure, or point at the
 * figure to find its pillars. The reveal plays on the first view only.
 */
export function WellnessScore({
  wellness,
  reveal = true,
  showScore = true,
}: {
  wellness: Wellness;
  /** Play the reveal (first view); otherwise show the final state at once. */
  reveal?: boolean;
  /** Show the overall 0–100 score (only when enough areas were assessed); otherwise just the pillars. */
  showScore?: boolean;
}) {
  const reduce = useReducedMotion();
  const id = useId().replace(/:/g, "");
  const [active, setActive] = useState<Region | null>(null);
  const color = scoreColor(wellness.score);
  const score = Math.min(100, Math.max(0, wellness.score));
  // The figure spans y = 5…204; the liquid surface sits at the score.
  const top = 5 + 199 * (1 - score / 100);
  const notAssessed = wellness.notAssessed ?? [];
  const of = wellness.pillars.length + notAssessed.length;

  return (
    <section aria-labelledby="wellness-heading" className="@container glass-strong rounded-[var(--radius-glass)] p-6 sm:p-8">
      <div className={clsx("grid items-center gap-8", showScore && "@xl:grid-cols-[auto_minmax(0,1fr)]")}>
        {showScore && (
        <div className="flex flex-col items-center text-center">
          <p id="wellness-heading" className="text-xs font-medium uppercase tracking-[0.2em] text-teal-deep">
            Overall wellness score
          </p>
          <div className="mt-4 flex items-center gap-4">
            <svg
              viewBox="0 0 126 210"
              className="h-52 w-auto overflow-visible"
              role="img"
              aria-label={`Wellness score ${wellness.score} out of 100: ${wellness.label}`}
              onMouseLeave={() => setActive(null)}
            >
              <defs>
                <clipPath id={`${id}-body`}>
                  <BodyShape />
                </clipPath>
                <linearGradient id={`${id}-liquid`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#8fd0b8" />
                  <stop offset="35%" stopColor={color} />
                  <stop offset="100%" stopColor="#0c3d33" />
                </linearGradient>
                <filter id={`${id}-glow`} x="-20%" y="-50%" width="140%" height="200%">
                  <feGaussianBlur stdDeviation="1.6" />
                </filter>
              </defs>

              {/* Empty body */}
              <g fill={TRACK}>
                <BodyShape />
              </g>

              {/* Liquid: rises to the score, with a wave drifting at the surface */}
              <g clipPath={`url(#${id}-body)`}>
                {/* The rise is pure CSS so it starts with the first paint (no wait for JavaScript). */}
                <g className={reveal ? "liquid-rise" : undefined} style={{ "--rise": `${210 - top + 8}px` } as React.CSSProperties}>
                  <g transform={`translate(0 ${top - 4})`}>
                    <g className={reduce ? undefined : "liquid-wave"}>
                      <path d={WAVE} fill={`url(#${id}-liquid)`} />
                    </g>
                    {/* Surface sheen and a soft glow line */}
                    <g className={reduce ? undefined : "liquid-wave liquid-wave--slow"} opacity="0.55">
                      <path d="M0 4 Q12.5 0 25 4 T50 4 T75 4 T100 4 T125 4 T150 4 T175 4 T200 4" fill="none" stroke="#ffffff" strokeWidth="1.4" filter={`url(#${id}-glow)`} />
                    </g>
                  </g>
                </g>

                {/* Highlighted part of the body for the pillar being explored */}
                {active && (
                  <m.g key={active} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }} fill="#f3c969" fillOpacity="0.6">
                    {active === "body" ? <BodyShape /> : REGION_SHAPE[active]}
                  </m.g>
                )}
              </g>

              {/* Outline when a part is highlighted */}
              {active && active !== "body" && (
                <g fill="none" stroke="#b8741a" strokeWidth="1.6" strokeOpacity="0.8" clipPath={`url(#${id}-body)`}>
                  {REGION_SHAPE[active]}
                </g>
              )}

              {/* Hit areas: point at the figure to find its pillars */}
              <g fill="transparent">
                {(Object.keys(REGION_SHAPE) as Exclude<Region, "body">[]).map((r) => (
                  <g key={r} onMouseEnter={() => setActive(r)} style={{ cursor: "pointer" }}>
                    {REGION_SHAPE[r]}
                  </g>
                ))}
              </g>

              {/* Scale: 0 / 50 / 100 beside the figure, with a marker at the score */}
              <g fontSize="7" fill="#5b6b62" fontFamily="inherit">
                {[0, 50, 100].map((v) => {
                  const y = 5 + 199 * (1 - v / 100);
                  return (
                    <g key={v}>
                      <line x1="96" x2="102" y1={y} y2={y} stroke="#9aa8a0" strokeWidth="0.8" />
                      <text x="105" y={y + 2.4}>
                        {v}
                      </text>
                    </g>
                  );
                })}
                <line x1="96" x2="96" y1="5" y2="204" stroke="#c9d3cd" strokeWidth="0.8" />
                <g className={reveal ? "liquid-rise" : undefined} style={{ "--rise": `${210 - top}px` } as React.CSSProperties}>
                  <path d={`M93 ${top} l-4 -3 v6 z`} fill={color} />
                </g>
              </g>
            </svg>
            <div className="text-left">
              <p className="font-display text-6xl leading-none text-forest">
                <CountUp value={wellness.score} duration={1150} animate={reveal} />
              </p>
              <p className="mt-1 text-xs text-muted">out of 100</p>
              <p className="mt-3 inline-block rounded-full bg-white/70 px-3 py-1 text-sm font-medium text-forest shadow-[inset_0_0_0_1px_rgba(18,41,31,0.08)]">
                {wellness.label}
              </p>
              {notAssessed.length > 0 && (
                <p className="mt-2 text-xs text-muted">
                  Based on {wellness.pillars.length} of {of} areas
                </p>
              )}
            </div>
          </div>
          <p className="mt-3 h-4 text-xs text-muted" aria-live="polite">
            {active
              ? `${REGION_LABEL[active]}: ${wellness.pillars
                  .filter((p) => PILLAR_REGION[p.key] === active)
                  .map((p) => `${p.name} ${p.score}`)
                  .join(" · ")}`
              : "Point at a bar or the body to explore"}
          </p>
        </div>
        )}

        <div>
          {showScore ? (
            <h3 className="font-display text-xl text-forest">How you&rsquo;re doing in each part of your wellbeing</h3>
          ) : (
            <h3 id="wellness-heading" className="font-display text-xl text-forest">
              How you&rsquo;re doing in each part of your wellbeing
            </h3>
          )}
          <p className="mt-1 text-sm text-muted">
            Higher is better. Based only on what you told us — not a medical test.
            {showScore
              ? notAssessed.length > 0 && " Areas we didn't ask about are marked “Not assessed” and left out of your score."
              : ` We asked about ${wellness.pillars.length} of ${of} areas — too few for an overall score, so each one is shown on its own.`}
          </p>
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted" aria-label="Colour key">
            {PILLAR_RANGES.map((r) => (
              <li key={r.min} className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-4 rounded-full" style={{ background: r.color }} aria-hidden />
                {r.label} · {r.range}
              </li>
            ))}
          </ul>
          <ul className="mt-5 space-y-1.5" onMouseLeave={() => setActive(null)}>
            {wellness.pillars.map((p, i) => {
              const region = PILLAR_REGION[p.key] ?? "body";
              const on = active === region;
              return (
                <li key={p.key}>
                  <button
                    type="button"
                    onMouseEnter={() => setActive(region)}
                    onFocus={() => setActive(region)}
                    onBlur={() => setActive(null)}
                    onClick={() => setActive((cur) => (cur === region ? null : region))}
                    aria-pressed={on}
                    className={clsx(
                      "grid w-full grid-cols-[6.5rem_minmax(0,1fr)_2.25rem] items-center gap-3 rounded-xl px-2 py-1.5 text-left text-sm transition-colors @sm:grid-cols-[7.5rem_minmax(0,1fr)_2.5rem]",
                      on ? "bg-sage/60" : "hover:bg-white/50",
                    )}
                  >
                    <span className="text-forest">{p.name}</span>
                    <span className="relative h-2.5 rounded-full" style={{ background: TRACK }} aria-hidden>
                      <span
                        className={reveal ? "reveal-bar absolute inset-y-0 left-0 rounded-full" : "absolute inset-y-0 left-0 rounded-full"}
                        style={{ width: `${Math.max(2, p.score)}%`, background: pillarRange(p.score).color, opacity: active && !on ? 0.55 : 1, animationDelay: reveal ? `${0.55 + i * 0.09}s` : undefined }}
                      />
                    </span>
                    <span className="text-right font-medium tabular-nums text-forest">
                      {p.score}
                      <span className="sr-only"> out of 100, {pillarRange(p.score).label.toLowerCase()}</span>
                    </span>
                  </button>
                </li>
              );
            })}
            {notAssessed.map((p) => (
              <li
                key={p.key}
                className="grid w-full grid-cols-[6.5rem_minmax(0,1fr)_2.25rem] items-center gap-3 px-2 py-1.5 text-sm @sm:grid-cols-[7.5rem_minmax(0,1fr)_2.5rem]"
              >
                <span className="text-muted">{p.name}</span>
                <span className="col-span-2 text-xs italic text-muted">
                  {p.mentioned ? "Not assessed — you mentioned this, but we didn’t ask more" : "Not assessed — we didn’t ask about this"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
