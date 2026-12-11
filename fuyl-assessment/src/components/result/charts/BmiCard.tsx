import { BMI_CUTS, bmiAdvice, formatBmi, type AssessmentResult } from "@/engine";

type Body = NonNullable<AssessmentResult["body"]>;

/** Zone colours: healthy in the report's teal; below/above in soft amber; obesity range in a deeper orange. Every zone is also labelled. */
const ZONE = { under: "#e6c27a", healthy: "#7ab8a1", over: "#e6c27a", obese: "#d98a5f" } as const;

/**
 * BMI: the number, where it sits on the cut-off scale (Asian-Indian or WHO),
 * and the healthy weight range for the person's height. Screening only — the
 * card says so.
 */
/** `advice`: show the "What to do" box (the concern-based summary). */
export function BmiCard({ body, advice = false }: { body: Body; advice?: boolean }) {
  const cut = BMI_CUTS[body.standard];
  const lo = 15;
  const hi = body.standard === "asian" ? 32 : 37;
  const pos = (v: number) => Math.min(100, Math.max(0, ((v - lo) / (hi - lo)) * 100));
  const zones = [
    { key: "under", from: lo, to: cut.under, label: "Underweight", range: `under ${cut.under}` },
    { key: "healthy", from: cut.under, to: cut.over, label: "Healthy", range: `${cut.under}–${(cut.over - 0.1).toFixed(1)}` },
    { key: "over", from: cut.over, to: cut.obese, label: "Overweight", range: `${cut.over}–${(cut.obese - 0.1).toFixed(1)}` },
    { key: "obese", from: cut.obese, to: hi, label: "Obesity", range: `${cut.obese}+` },
  ] as const;
  const [minKg, maxKg] = body.healthyRange;
  const gap = body.weightKg > maxKg ? body.weightKg - maxKg : body.weightKg < minKg ? minKg - body.weightKg : 0;

  return (
    <section aria-labelledby="bmi-heading" className="@container glass-strong rounded-[var(--radius-glass)] p-6 sm:p-8">
      <div className="grid items-center gap-8 @xl:grid-cols-[13rem_minmax(0,1fr)]">
        <div className="text-center @xl:text-left">
          <p id="bmi-heading" className="text-xs font-medium uppercase tracking-[0.2em] text-teal-deep">
            Body mass index (BMI)
          </p>
          <p className="mt-3 font-display text-6xl leading-none text-forest tabular-nums">{formatBmi(body.bmi)}</p>
          <p className="mt-3 inline-block rounded-full bg-white/70 px-3 py-1 text-sm font-medium text-forest shadow-[inset_0_0_0_1px_rgba(18,41,31,0.08)]">{body.label}</p>
          <p className="mt-2 text-xs text-muted">
            {body.heightCm} cm · {body.weightKg} kg
          </p>
        </div>

        <div>
          <h3 className="font-display text-xl text-forest">Where your BMI sits</h3>
          <p className="mt-1 text-sm text-muted">
            {body.standard === "asian"
              ? `Using the cut-offs for ${body.population ?? "Asian adults"} (WHO Asia-Pacific), which are lower than the international ones.`
              : "Using the WHO international cut-offs."}
          </p>

          {/* Scale with a marker for the person's BMI. */}
          <div className="mt-9" role="img" aria-label={`BMI ${formatBmi(body.bmi)}: ${body.label}. Healthy range ${cut.under} to ${(cut.over - 0.1).toFixed(1)}.`}>
            <div className="relative">
              <span
                className="absolute -top-7 -translate-x-1/2 whitespace-nowrap rounded-full bg-forest px-2 py-0.5 text-[11px] font-medium text-white"
                style={{ left: `${Math.min(92, Math.max(8, pos(body.bmi)))}%` }}
              >
                You · {formatBmi(body.bmi)}
              </span>
              <div className="flex h-3 gap-[2px] overflow-hidden rounded-full">
                {zones.map((z) => (
                  <span key={z.key} className="h-full" style={{ width: `${pos(z.to) - pos(z.from)}%`, background: ZONE[z.key] }} />
                ))}
              </div>
              <span className="absolute top-1/2 h-5 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-forest ring-2 ring-white" style={{ left: `${pos(body.bmi)}%` }} aria-hidden />
            </div>
            <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs text-muted @md:grid-cols-4">
              {zones.map((z) => {
                const current = body.category === (z.key === "under" ? "underweight" : z.key === "over" ? "overweight" : z.key);
                return (
                  <li key={z.key} className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: ZONE[z.key] }} aria-hidden />
                    <span className={current ? "font-semibold text-forest" : ""}>
                      {z.label} <span className="tabular-nums">{z.range}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>

          <p className="mt-5 text-sm leading-relaxed text-forest">
            For your height, a healthy weight is about{" "}
            <strong className="font-medium">
              {minKg}–{maxKg} kg
            </strong>
            {gap > 0 ? `; you're about ${gap} kg ${body.weightKg > maxKg ? "above" : "below"} that range.` : "."}
          </p>
          {advice && (
          <div className="mt-4 rounded-2xl bg-sage/50 p-4">
            <h4 className="text-xs font-semibold uppercase tracking-[0.14em] text-teal-deep">What to do</h4>
            <ul className="mt-2 space-y-1.5">
              {(body.advice ?? bmiAdvice(body.category)).map((t) => (
                <li key={t} className="flex gap-2 text-sm leading-snug text-forest">
                  <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-teal" aria-hidden /> {t}
                </li>
              ))}
            </ul>
          </div>
          )}
          <p className="mt-3 text-xs leading-relaxed text-muted">
            {body.olderAdult && "Over 65, a BMI a little above this range is often fine — your doctor can say what's right for you. "}
            BMI is a quick screening number — it can&rsquo;t tell muscle from fat, so very muscular people can read high. Talk to a doctor before setting a weight goal.
          </p>
        </div>
      </div>
    </section>
  );
}
