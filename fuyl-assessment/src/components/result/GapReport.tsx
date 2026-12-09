import { CheckCircle2, CircleDashed, CircleDot, Info } from "lucide-react";
import type { CoverStatus, GapReport as Gaps, NutrientGap } from "@/engine";
import { DIET, SERVE, TRACK } from "./charts/palette";

/**
 * "Your gaps": the nutrients your meals fall shortest on, why (from your own
 * answers), and how much one serve of COMPLETE+ fills — then what COMPLETE+
 * doesn't cover. Shown on the summary and in the Nutrition chapter.
 */
/** Status from meals + one serve (older reports have no `status`: work it out the same way). */
const statusOf = (g: NutrientGap): CoverStatus => g.status ?? (g.totalPct >= 100 ? "covered" : g.totalPct >= 90 ? "almost" : "partly");

export const STATUS = {
  covered: { label: "Filled by one serve", icon: CheckCircle2, cls: "text-teal-deep" },
  almost: { label: "Almost filled", icon: CircleDot, cls: "text-teal-deep" },
  partly: { label: "Partly filled", icon: CircleDashed, cls: "text-ember-deep" },
} as const;

export function GapReport({ gaps, id, title = true }: { gaps: Gaps; id?: string; /** Show the section heading (off when a chapter heading already names it). */ title?: boolean }) {
  const source = gaps.primary === "global" ? "US NIH" : "ICMR-NIN 2020";
  const counts = { covered: 0, almost: 0, partly: 0 };
  gaps.items.forEach((g) => counts[statusOf(g)]++);
  return (
    <section id={id} aria-labelledby={id ? `${id}-heading` : undefined} className="scroll-mt-24">
      {title && (
        <h2 id={id ? `${id}-heading` : undefined} className="font-display text-2xl text-forest sm:text-3xl">
          Your gaps &amp; how COMPLETE+ fills them
        </h2>
      )}
      <p className={`${title ? "mt-2" : ""} max-w-3xl text-sm leading-relaxed text-muted`}>
        Estimated from your answers about a typical week, against your daily need ({source}). It&rsquo;s a rough guide, not a blood test.
      </p>

      <div className="glass-strong mt-4 rounded-[var(--radius-glass)] p-6 sm:p-8">
        {gaps.items.length > 0 && (
          <ul className="mb-6 flex flex-wrap gap-2 text-sm" aria-label="Summary">
            {(Object.keys(STATUS) as CoverStatus[])
              .filter((k) => counts[k] > 0)
              .map((k) => {
                const S = STATUS[k];
                return (
                  <li key={k} className={`inline-flex items-center gap-1.5 rounded-full bg-white/70 px-3 py-1 font-medium shadow-[inset_0_0_0_1px_rgba(18,41,31,0.08)] ${S.cls}`}>
                    <S.icon className="h-4 w-4" aria-hidden />
                    {counts[k]} {S.label.toLowerCase()}
                  </li>
                );
              })}
          </ul>
        )}
        {gaps.items.length > 0 && (
          <p className="-mt-2 mb-6 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-3 rounded-full" style={{ background: DIET }} aria-hidden /> Your meals (estimated)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-3 rounded-full" style={{ background: SERVE }} aria-hidden /> One serve of COMPLETE+
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-[2px] bg-forest/60" aria-hidden /> Daily need
            </span>
          </p>
        )}
        {gaps.items.length ? (
          <ol className="space-y-6">
            {gaps.items.map((g, i) => {
              const scale = Math.max(100, g.totalPct) * 1.05;
              const S = STATUS[statusOf(g)];
              const w = (v: number) => `${(Math.min(v, scale) / scale) * 100}%`;
              return (
                <li key={g.key} className="grid gap-2 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-5">
                  <div>
                    <p className="font-display text-lg text-forest">
                      <span className="mr-1.5 text-sm text-muted tabular-nums">{i + 1}.</span>
                      {g.name}
                    </p>
                    <p className={`mt-1 inline-flex items-center gap-1 text-xs font-medium ${S.cls}`}>
                      <S.icon className="h-3.5 w-3.5" aria-hidden />
                      {S.label}
                    </p>
                  </div>
                  <div>
                    <span className="relative block h-2.5 rounded-full" style={{ background: TRACK }} aria-hidden>
                      <span className="absolute inset-y-0 left-0 flex gap-[2px]" style={{ width: w(g.totalPct) }}>
                        {g.dietPct > 0 && <span className="h-full rounded-l-full" style={{ flexGrow: g.dietPct, background: DIET }} />}
                        <span className="h-full rounded-r-full" style={{ flexGrow: g.servePct, background: SERVE, borderRadius: g.dietPct > 0 ? undefined : 9999 }} />
                      </span>
                      <span className="absolute -top-1 h-[18px] w-[2px] bg-forest/60" style={{ left: w(100) }} />
                    </span>
                    <p className="mt-1.5 text-sm text-forest tabular-nums">
                      Your meals about {g.dietPct}% · one serve +{g.servePct}% → <strong className="font-semibold">{g.totalPct}%</strong> of your daily need
                    </p>
                    <p className="mt-1 text-sm leading-relaxed text-muted">
                      <span className="font-medium text-forest">Why: </span>
                      {g.reasons.join(". ")}.
                    </p>
                    {g.tip && (
                      <p className="mt-1 text-sm leading-relaxed text-muted">
                        <span className="font-medium text-forest">To close the rest: </span>
                        {g.tip}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="text-sm text-muted">Your usual meals already give about your full daily need of every vitamin and mineral we could estimate.</p>
        )}

        {gaps.notCovered.length > 0 && (
          <div className="mt-6 border-t border-forest/10 pt-5">
            <h3 className="font-display text-lg text-forest">Not covered by COMPLETE+</h3>
            <ul className="mt-3 grid gap-3 sm:grid-cols-2">
              {gaps.notCovered.map((n) => (
                <li key={n.key} className="glass rounded-2xl p-4 text-sm leading-relaxed">
                  <p className="font-medium text-forest">{n.name}</p>
                  <p className="mt-1 text-muted">
                    {n.text} {n.tip}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        )}

        <p className="mt-5 flex items-start gap-2 text-xs leading-relaxed text-muted">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-deep" aria-hidden />
          <span>Nutrients we can&rsquo;t estimate from a short questionnaire aren&rsquo;t listed here. If you take medicines or are pregnant, check with your doctor first.</span>
        </p>
      </div>
    </section>
  );
}
