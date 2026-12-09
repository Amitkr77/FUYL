import { AlertTriangle, Apple, CheckCircle2, CircleDashed, FlaskConical, Gauge, Leaf, MessageCircle, Scale, ShieldCheck, Sparkles, Target } from "lucide-react";
import { CountUp } from "./charts/CountUp";
import type { AssessmentResult, Finding, NutrientRow } from "@/engine";

/** Report sections added on top of the original layout: the summary of findings and the India-vs-global nutrient table. */

const FINDING_ICON: Record<Finding["kind"], typeof Target> = {
  focus: Target,
  safety: ShieldCheck,
  nutrition: FlaskConical,
  ingredients: Leaf,
  wellness: Gauge,
  body: Scale,
  diet: Apple,
  noted: MessageCircle,
  unassessed: CircleDashed,
};

export interface FindingStats {
  areas: number;
  /** Nutrients low in the person's meals, and how many one serve fully fills (when the food check was answered). */
  gaps?: { count: number; filled: number };
  safety: { level: AssessmentResult["safety"]["level"]; checks: number };
}

function Tile({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <div className="rounded-2xl bg-white/65 p-4 shadow-[inset_0_0_0_1px_rgba(18,41,31,0.06)]">
      <p className="font-display text-3xl leading-none text-forest @md:text-4xl">{children}</p>
      <p className="mt-2 text-xs leading-snug text-muted">{label}</p>
    </div>
  );
}

/** Headline numbers: the stat-tile row at the top of the findings card. */
function StatTiles({ stats }: { stats: FindingStats }) {
  const serious = stats.safety.level === "consult" || stats.safety.level === "caution" || stats.safety.level === "stop";
  return (
    <div className="mt-6 grid grid-cols-2 gap-3 @2xl:grid-cols-4">
      {stats.gaps && (
        <Tile label={stats.gaps.count === 1 ? "nutrient low in your meals" : "nutrients low in your meals"}>
          <CountUp value={stats.gaps.count} />
        </Tile>
      )}
      {stats.gaps && stats.gaps.count > 0 && (
        <Tile label="fully filled by one serve">
          <CountUp value={stats.gaps.filled} />
          <span className="text-lg text-muted">/{stats.gaps.count}</span>
        </Tile>
      )}
      <Tile label={stats.areas === 1 ? "focus area" : "focus areas"}>
        <CountUp value={stats.areas} />
      </Tile>
      <Tile label={serious ? `thing${stats.safety.checks === 1 ? "" : "s"} to check with your doctor` : "safety check"}>
        {serious ? (
          <span className="inline-flex items-center gap-2">
            <AlertTriangle className="h-6 w-6 text-ember-deep" aria-hidden />
            <CountUp value={stats.safety.checks} />
          </span>
        ) : (
          <span className="inline-flex items-center gap-2 text-2xl @md:text-3xl">
            <ShieldCheck className="h-6 w-6 text-teal-deep" aria-hidden /> Clear
          </span>
        )}
      </Tile>
    </div>
  );
}

export function FindingsCard({ findings, stats }: { findings: NonNullable<AssessmentResult["findings"]>; stats?: FindingStats }) {
  return (
    <section aria-labelledby="findings-heading" className="@container glass-strong rounded-[var(--radius-glass)] p-6 sm:p-9">
      <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-[0.2em] text-teal-deep">
        <Sparkles className="h-3.5 w-3.5" aria-hidden /> Summary of your findings
      </p>
      <h2 id="findings-heading" className="mt-3 text-balance font-display text-2xl leading-snug text-forest sm:text-3xl">
        {findings.headline}
      </h2>
      {stats && <StatTiles stats={stats} />}
      <ul className="mt-6 space-y-3">
        {findings.points.map((p) => {
          const Icon = FINDING_ICON[p.kind] ?? CheckCircle2;
          return (
            <li key={p.text} className="flex gap-3 text-[15px] leading-relaxed text-forest">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sage/70">
                <Icon className="h-3.5 w-3.5 text-forest" aria-hidden />
              </span>
              <span>{p.text}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Short "% of daily need" text for an ingredient tile (the person's guideline only — India unless they live elsewhere). */
export function nutrientNote(rows: NutrientRow[] | undefined, key: string, primary: "india" | "global" = "india"): string | null {
  const r = rows?.find((x) => x.key === key);
  return r ? `${primary === "global" ? r.globalPct : r.indiaPct}% of your daily need` : null;
}

/** Areas outside the chosen focus areas that the person's answers mentioned — reported as said, not explored. */
export function AlsoNoted({ items }: { items: NonNullable<AssessmentResult["alsoNoted"]> }) {
  if (!items.length) return null;
  return (
    <section aria-labelledby="also-noted-heading" className="glass rounded-[var(--radius-glass)] p-6 sm:p-8">
      <h2 id="also-noted-heading" className="flex items-center gap-2 font-display text-xl text-forest">
        <MessageCircle className="h-5 w-5 text-teal-deep" aria-hidden /> Also noticed in your answers
      </h2>
      <p className="mt-1 text-sm text-muted">Outside your focus areas, so we didn&rsquo;t ask more — worth keeping an eye on.</p>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {items.map((n) => (
          <li key={n.key} className="rounded-2xl bg-white/55 p-4">
            <p className="text-sm font-medium text-forest">{n.name}</p>
            <ul className="mt-1 space-y-0.5">
              {n.reasons.map((r) => (
                <li key={r} className="text-sm text-muted">
                  {r}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** "Why am I seeing this?": the person's own answers behind an area, as they appear in "Your answers". */
export function WhyThis({ evidence, summary, isPriority }: { evidence?: string[]; summary: AssessmentResult["summary"]; isPriority?: boolean }) {
  const keys = new Set(evidence ?? []);
  const lines = summary.filter((l) => keys.has(l.questionKey) || (isPriority && (l.questionKey === "priorities" || l.questionKey === "priorities_other")));
  if (!lines.length) return null;
  return (
    <details className="group mt-4 rounded-2xl bg-white/45 px-4 py-3">
      <summary className="cursor-pointer list-none text-sm font-medium text-teal-deep">
        <span className="group-open:hidden">Why am I seeing this?</span>
        <span className="hidden group-open:inline">Hide the answers behind this</span>
      </summary>
      <p className="mt-2 text-xs text-muted">Everything in this card comes from these answers:</p>
      <ul className="mt-1.5 space-y-1">
        {lines.map((l) => (
          <li key={l.questionKey} className="text-sm text-forest">
            {l.text}
          </li>
        ))}
      </ul>
    </details>
  );
}
