import Link from "next/link";
import { ArrowRight, ArrowUpRight, Footprints, Gauge, Pill, Salad, Scale, ShieldAlert, ShieldCheck, Target, type LucideIcon } from "lucide-react";
import type { AssessmentResult, NutrientRow, ResultArea } from "@/engine";
import { COVERAGE, DIET, SERVE, TRACK } from "./charts/palette";
import { AREA_FIT, FIT_DISCLAIMER } from "@/kb/fit";
import { AREA_ICON } from "@/components/icons";


const LEVEL = { high: "High match", moderate: "Moderate match", mild: "Mild match" } as const;
const short = (n: string) => n.replace(/\s*\(.*\)$/, "");
/** A nutrient name mid-sentence: "vitamin B2", "magnesium" (keeps the vitamin letter capitalised). */
const nutrientInText = (n: string) => (n.startsWith("Vitamin ") ? `vitamin ${n.slice(8)}` : n.toLowerCase());
const joinNames = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/** The headline numbers, as tiles that jump to their section. */
export function KpiStrip({ result, reveal = false }: { result: AssessmentResult; /** First view: tiles arrive one by one. */ reveal?: boolean }) {
  const checks = result.safety.notes.filter((n) => n.level === "consult" || n.level === "caution").length;
  const tiles = [
    result.wellness && { href: "#wellness", icon: Gauge, value: `${result.wellness.score}`, unit: "/100", label: `Wellness · ${result.wellness.label}` },
    result.body && { href: "#body", icon: Scale, value: result.body.bmi.toFixed(1), unit: "", label: `BMI · ${result.body.label}` },
    { href: "#areas", icon: Target, value: `${result.areas.length}`, unit: "", label: result.areas.length === 1 ? "Focus area" : "Focus areas" },
    { href: "#safety", icon: checks ? ShieldAlert : ShieldCheck, value: checks ? `${checks}` : "Clear", unit: "", label: checks ? `To check with a doctor` : "Safety check", warn: checks > 0 },
  ].filter(Boolean) as { href: string; icon: LucideIcon; value: string; unit: string; label: string; warn?: boolean }[];
  return (
    <ul className="grid grid-cols-2 gap-3 md:grid-cols-4" aria-label="Your results at a glance">
      {tiles.map((t, i) => (
        <li key={t.label} className={reveal ? "reveal-pop" : undefined} style={reveal ? { animationDelay: `${0.15 + i * 0.1}s` } : undefined}>
          <a href={t.href} className="glass group flex h-full flex-col gap-2 rounded-2xl p-4 transition-colors hover:bg-white/80">
            <t.icon className={t.warn ? "h-5 w-5 text-ember-deep" : "h-5 w-5 text-teal-deep"} aria-hidden />
            <span className="font-display text-3xl leading-none text-forest tabular-nums">
              {t.value}
              {t.unit && <span className="text-base text-muted">{t.unit}</span>}
            </span>
            <span className="text-xs leading-snug text-muted">{t.label}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

/**
 * Everyday foods with the same nutrients as an area's COMPLETE+ vitamins and
 * minerals (already matched to the person's diet), one from each nutrient in
 * turn so the list is varied.
 */
function foodsFor(area: ResultArea, rows: NutrientRow[] | undefined, limit = 3): string[] {
  if (!rows) return [];
  const lists = area.ingredients.map((i) => rows.find((r) => r.key === i.key)?.sources ?? []).filter((l) => l.length);
  const out: string[] = [];
  for (let n = 0; out.length < limit && n < 6; n++) {
    for (const l of lists) {
      const f = l[n];
      if (f && !out.includes(f)) out.push(f);
      if (out.length >= limit) break;
    }
  }
  return out;
}

/** One labelled row of chips on a focus-area card. */
function WorksRow({ label, icon: Icon, items, tone = "chip", children }: { label: string; icon: LucideIcon; items: string[]; tone?: "chip" | "plain"; children?: React.ReactNode }) {
  if (!items.length) return null;
  return (
    <section className="rounded-2xl bg-white/45 p-3 shadow-[inset_0_0_0_1px_rgba(18,41,31,0.05)]">
      <h4 className="flex items-center gap-1.5 text-xs font-semibold text-forest">
        <Icon className="h-3.5 w-3.5 shrink-0 text-teal-deep" aria-hidden />
        {label}
      </h4>
      {tone === "chip" ? (
        <ul className="mt-1.5 flex flex-wrap gap-1.5">
          {items.map((t) => (
            <li key={t} className="rounded-full bg-white/70 px-2.5 py-1 text-xs text-forest shadow-[inset_0_0_0_1px_rgba(18,41,31,0.06)]">
              {t}
            </li>
          ))}
        </ul>
      ) : (
        <ul className="mt-1.5 space-y-1">
          {items.map((t) => (
            <li key={t} className="flex gap-1.5 text-xs leading-snug text-forest">
              <span className="mt-[5px] h-1 w-1 shrink-0 rounded-full bg-teal" aria-hidden /> {t}
            </li>
          ))}
        </ul>
      )}
      {children}
    </section>
  );
}

export type MatchBands = { high: number; moderate: number };
const LEVEL_COLOR = { mild: COVERAGE[0], moderate: COVERAGE[1], high: COVERAGE[3] } as const;

/** The match bar: a track split into the Mild / Moderate / High zones, filled to the person's match. */
function MatchScale({ value, level, bands, name }: { value: number; level: ResultArea["level"]; bands: MatchBands; name: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs text-muted">How strongly your answers point here</span>
        <span className="font-display text-lg leading-none tabular-nums text-forest">{value}%</span>
      </div>
      <div
        className="relative mt-2 h-2.5 overflow-hidden rounded-full"
        role="meter"
        aria-label={`${name}: ${value}% match, ${LEVEL[level].toLowerCase()}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        style={{ background: TRACK }}
      >
        <span className="reveal-bar absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.max(2, value)}%`, background: LEVEL_COLOR[level] }} />
        {[bands.moderate, bands.high].map((t) => (
          <span key={t} className="absolute inset-y-0 w-[2px] bg-white/90" style={{ left: `${t}%` }} aria-hidden />
        ))}
      </div>
      <div className="relative mt-1 h-3 text-[10px] text-muted" aria-hidden>
        <span className="absolute left-0">Mild</span>
        <span className="absolute -translate-x-1/2" style={{ left: `${(bands.moderate + bands.high) / 2}%` }}>
          Moderate
        </span>
        <span className="absolute -translate-x-1/2" style={{ left: `${(bands.high + 100) / 2}%` }}>
          High
        </span>
      </div>
    </div>
  );
}

/** What the match % means, once above the cards. */
export function MatchLegend({ bands = { high: 50, moderate: 25 } }: { bands?: MatchBands }) {
  const items = [
    { key: "mild", label: `Mild · under ${bands.moderate}%` },
    { key: "moderate", label: `Moderate · ${bands.moderate}–${bands.high - 1}%` },
    { key: "high", label: `High · ${bands.high}%+` },
  ] as const;
  return (
    <div className="glass rounded-2xl px-4 py-3 text-sm text-muted">
      <p>
        <strong className="font-medium text-forest">What the % means:</strong> how strongly your answers — your priorities, what you&rsquo;ve noticed and your daily habits —
        point to each area. It&rsquo;s not a health test or a deficiency score.
      </p>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {items.map((i) => (
          <li key={i.key} className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-4 rounded-full" style={{ background: LEVEL_COLOR[i.key] }} aria-hidden />
            {i.label}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Focus areas as picture cards: icon, name, match and one reason — then
 * "what works": the COMPLETE+ ingredients for it, everyday foods with the
 * same nutrients, and a couple of simple habits. Short chips, no paragraphs.
 */
export function FocusAreaTiles({
  areas,
  nutrients,
  primary = "india",
  bands = { high: 50, moderate: 25 },
}: {
  areas: ResultArea[];
  nutrients?: NutrientRow[];
  primary?: "india" | "global";
  bands?: MatchBands;
}) {
  const servePct = (r: NutrientRow) => (primary === "global" ? r.globalPct : r.indiaPct);
  const need = (r: NutrientRow) => (primary === "global" ? r.global : r.india);
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {areas.map((a, i) => {
        const Icon = AREA_ICON[a.key] ?? Target;
        // How one serve fills the gap: vitamins and minerals show the share of the daily need; botanicals just their name.
        const ingredients = a.ingredients.slice(0, 3).map((x) => {
          const row = nutrients?.find((r) => r.key === x.key);
          return row ? `${short(x.name)} · ${servePct(row)}%` : short(x.name);
        });
        // The biggest gap from the person's own meals among this area's nutrients, if we estimated it.
        const gap = a.ingredients
          .map((x) => nutrients?.find((r) => r.key === x.key && r.diet !== undefined))
          .filter((r): r is NutrientRow => Boolean(r))
          .map((r) => ({ r, diet: Math.round(((r.diet ?? 0) / need(r)) * 100) }))
          .filter((g) => g.diet < 100)
          .sort((x, y) => x.diet - y.diet)[0];
        const foods = foodsFor(a, nutrients);
        const habits = a.tips.slice(0, 2).map((t) => t.replace(/\.$/, ""));
        return (
          <li key={a.key}>
            <article className="glass flex h-full flex-col rounded-[var(--radius-glass)] p-5">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-sage/70 text-forest">
                  <Icon className="h-5 w-5" aria-hidden />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted">
                    #{i + 1} · {LEVEL[a.level]}
                  </p>
                  <h3 className="truncate font-display text-xl text-forest">{a.name}</h3>
                </div>
              </div>
              <div className="mt-4">
                <MatchScale value={a.match} level={a.level} bands={bands} name={a.name} />
              </div>
              <p className="mt-3 text-sm leading-snug text-muted">{a.isPriority ? "You chose this as a top priority" : (a.reasons[0] ?? "Based on your answers")}</p>
              {(ingredients.length > 0 || foods.length > 0 || habits.length > 0) && (
                <div className="mt-4 space-y-2.5 border-t border-line/50 pt-4" aria-label={`What works for ${a.name}`}>
                  <p className="text-xs font-medium uppercase tracking-[0.14em] text-teal-deep">What works</p>
                  <WorksRow label={`Food sources that support ${a.name.toLowerCase()}`} icon={Salad} items={foods} />
                  <WorksRow label="Lifestyle changes & habits" icon={Footprints} items={habits} tone="plain" />
                  <WorksRow label="How FUYL COMPLETE+ fills the gap" icon={Pill} items={ingredients}>
                    {gap && (
                      <p className="mt-2 text-xs leading-snug text-muted">
                        Your meals give about <strong className="font-medium text-forest">{gap.diet}%</strong> of your daily {nutrientInText(short(gap.r.name))}; one serve adds{" "}
                        <strong className="font-medium text-forest">{servePct(gap.r)}%</strong>.
                      </p>
                    )}
                  </WorksRow>
                </div>
              )}
            </article>
          </li>
        );
      })}
    </ul>
  );
}

/** Nutrition at a glance: one big number and the three biggest gaps in the person's meals. */
export function NutritionSnapshot({ nutrients, detailHref }: { nutrients: NonNullable<AssessmentResult["nutrients"]>; detailHref: string }) {
  const global = nutrients.primary === "global";
  const need = (r: NutrientRow) => (global ? r.global : r.india);
  const servePct = (r: NutrientRow) => (global ? r.globalPct : r.indiaPct);
  const half = nutrients.rows.filter((r) => servePct(r) >= 50).length;
  const gaps = nutrients.rows
    .filter((r) => r.diet !== undefined)
    .map((r) => ({ r, diet: Math.round(((r.diet ?? 0) / need(r)) * 100) }))
    .sort((a, b) => a.diet - b.diet)
    .slice(0, 3);
  return (
    <div className="glass-strong grid gap-6 rounded-[var(--radius-glass)] p-6 sm:p-8 md:grid-cols-[13rem_minmax(0,1fr)] md:items-center">
      <div className="text-center md:text-left">
        <p className="font-display text-6xl leading-none text-forest tabular-nums">
          {half}
          <span className="text-2xl text-muted">/{nutrients.rows.length}</span>
        </p>
        <p className="mt-2 text-sm text-muted">vitamins &amp; minerals where one serve covers at least half your daily need</p>
      </div>
      <div>
        {gaps.length > 0 ? (
          <>
            <h3 className="font-display text-lg text-forest">Where your meals fall shortest</h3>
            <ul className="mt-3 space-y-3">
              {gaps.map(({ r, diet }) => {
                const serve = servePct(r);
                const scale = Math.max(100, diet + serve) * 1.05;
                const w = (v: number) => `${(Math.min(v, scale) / scale) * 100}%`;
                return (
                  <li key={r.key} className="grid grid-cols-[7rem_minmax(0,1fr)] items-center gap-3 text-sm" title={`${short(r.name)}: meals about ${diet}%, one serve +${serve}%`}>
                    <span className="truncate text-forest">{short(r.name)}</span>
                    <span>
                      <span className="relative block h-2.5 rounded-full" style={{ background: TRACK }} aria-hidden>
                        <span className="absolute inset-y-0 left-0 flex gap-[2px]" style={{ width: w(diet + serve) }}>
                          {diet > 0 && <span className="h-full rounded-l-full" style={{ flexGrow: diet, background: DIET }} />}
                          <span className="h-full rounded-r-full" style={{ flexGrow: serve, background: SERVE, borderRadius: diet > 0 ? undefined : 9999 }} />
                        </span>
                        <span className="absolute -top-1 h-[18px] w-[2px] bg-forest/60" style={{ left: w(100) }} />
                      </span>
                      <span className="mt-1 block text-xs text-muted">
                        Meals ≈ {diet}% · one serve +{serve}%
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-3 rounded-full" style={{ background: DIET }} aria-hidden /> Your meals (estimated)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-3 rounded-full" style={{ background: SERVE }} aria-hidden /> One serve
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-[2px] bg-forest/60" aria-hidden /> Daily need
              </span>
            </p>
          </>
        ) : (
          <p className="text-sm text-muted">See how one serve compares with each vitamin and mineral you need a day.</p>
        )}
        <Link href={`${detailHref}#nutrition`} className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-teal-deep underline-offset-4 hover:underline">
          See all {nutrients.rows.length} vitamins &amp; minerals <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>
    </div>
  );
}

/** "Where FUYL fits": one line per focus area naming the ingredients that support it, then the product link. */
export function WhereFuylFits({ areas, goHref, consult }: { areas: ResultArea[]; goHref: string; consult: boolean }) {
  const lines = areas
    .map((a) => {
      const fit = AREA_FIT[a.key] ?? { title: a.name, support: `${a.name.toLowerCase()} support` };
      const names = a.ingredients.slice(0, 3).map((i) => i.name);
      return names.length ? { key: a.key, title: fit.title, text: `FUYL contains ${joinNames(names)} for ${fit.support}.` } : null;
    })
    .filter(Boolean) as { key: string; title: string; text: string }[];
  if (!lines.length) return null;
  return (
    <section aria-labelledby="fits-heading">
      <h2 id="fits-heading" className="font-display text-2xl text-forest sm:text-3xl">
        Where FUYL fits
      </h2>
      <div className="glass-strong mt-4 rounded-[var(--radius-glass)] p-6 sm:p-8">
        <ul className="space-y-4">
          {lines.map((l) => {
            const Icon = AREA_ICON[l.key] ?? Target;
            return (
              <li key={l.key} className="flex gap-3">
                <Icon className="mt-1 h-5 w-5 shrink-0 text-teal-deep" aria-hidden />
                <p className="text-[15px] leading-relaxed text-forest">
                  <strong className="font-semibold">{l.title}.</strong> {l.text}
                </p>
              </li>
            );
          })}
        </ul>
        <p className="mt-5 text-sm text-muted">{FIT_DISCLAIMER}</p>
        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
          <a href={goHref} className="inline-flex h-12 items-center gap-2 rounded-full bg-forest px-7 text-[15px] font-medium text-white shadow-[0_12px_30px_-12px_rgba(18,41,31,0.6)] hover:bg-forest-soft">
            Explore FUYL <ArrowUpRight className="h-4 w-4" aria-hidden />
          </a>
          <p className={consult ? "text-sm font-medium text-ember-deep" : "text-sm font-medium text-forest"}>Consult your doctor before use.</p>
        </div>
      </div>
    </section>
  );
}

/**
 * The ending (peak–end: the last thing people see is personal, not a
 * disclaimer): a short sign-off with their strongest area and biggest
 * opportunity, and where to find the full report.
 */
export function SignOff({
  name,
  wellness,
  pdfHref,
  detailHref,
  emailNote,
}: {
  name?: string;
  wellness?: AssessmentResult["wellness"];
  pdfHref: string;
  detailHref: string;
  emailNote: string;
}) {
  const sorted = wellness ? [...wellness.pillars].sort((a, b) => b.score - a.score) : [];
  const strong = sorted[0];
  const weak = sorted.at(-1);
  return (
    <section aria-labelledby="signoff-heading" className="rounded-[var(--radius-glass)] border border-line/60 bg-white/50 p-6 text-center sm:p-10">
      <h2 id="signoff-heading" className="font-display text-2xl text-forest sm:text-3xl">
        That&rsquo;s your report{name ? `, ${name}` : ""}.
      </h2>
      {strong && weak && strong !== weak && (
        <p className="mx-auto mt-3 max-w-xl text-[15px] leading-relaxed text-muted">
          Your strongest area is <strong className="font-medium text-forest">{strong.name.toLowerCase()}</strong>; your biggest opportunity is{" "}
          <strong className="font-medium text-forest">{weak.name.toLowerCase()}</strong>. Small, steady steps add up — come back any time to see how you&rsquo;re doing.
        </p>
      )}
      <div className="mt-6 flex flex-wrap justify-center gap-3 print:hidden">
        <a href={pdfHref} download className="glass inline-flex h-11 items-center gap-2 rounded-full px-5 text-sm font-medium text-forest hover:bg-white/80">
          Download PDF
        </a>
        <Link href={detailHref} className="inline-flex h-11 items-center gap-2 rounded-full bg-forest px-5 text-sm font-medium text-white hover:bg-forest-soft">
          View detailed report <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>
      <p className="mt-5 text-xs text-muted">{emailNote}</p>
    </section>
  );
}
