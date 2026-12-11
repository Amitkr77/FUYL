import { Footprints, Gauge, Info, Layers, Pill, Salad, Scale, ShieldAlert, ShieldCheck, Target, type LucideIcon } from "lucide-react";
import type { AssessmentResult, CommonIngredient, NutrientRow, ResultArea } from "@/engine";
import { COVERAGE } from "./charts/palette";
import { AREA_ICON } from "@/components/icons";

const LEVEL = { high: "High match", moderate: "Moderate match", mild: "Mild match" } as const;
const short = (n: string) => n.replace(/\s*\(.*\)$/, "");

/**
 * The headline numbers, as tiles that jump to their section. With a food
 * check: gaps found, how many one serve fills, focus areas, safety. Without
 * one: wellness (when enough was assessed), BMI, focus areas, safety.
 */
export function KpiStrip({
  result,
  showScore,
  reveal = false,
  focus,
}: {
  result: AssessmentResult;
  showScore: boolean;
  /** First view: tiles arrive one by one. */
  reveal?: boolean;
  /** Override the focus-area tile (the concern-based summary counts the chosen priorities and links to "What helps"). */
  focus?: { count: number; href: string };
}) {
  const checks = result.safety.notes.filter((n) => n.level === "consult" || n.level === "caution").length;
  const gaps = result.showProduct ? result.gaps : undefined;
  const filled = gaps?.items.filter((g) => (g.status ?? (g.totalPct >= 100 ? "covered" : "partly")) === "covered").length ?? 0;
  const tiles = [
    gaps && { href: "#gaps", icon: Salad, value: `${gaps.items.length}`, unit: "", label: gaps.items.length === 1 ? "Nutrient low in your meals" : "Nutrients low in your meals" },
    gaps && gaps.items.length > 0 && { href: "#gaps", icon: Pill, value: `${filled}`, unit: `/${gaps.items.length}`, label: "Fully filled by one serve" },
    !gaps && showScore && result.wellness && { href: "#wellbeing", icon: Gauge, value: `${result.wellness.score}`, unit: "/100", label: `Wellness · ${result.wellness.label}` },
    !gaps && result.body && { href: "#wellbeing", icon: Scale, value: result.body.bmi.toFixed(1), unit: "", label: `BMI · ${result.body.label}` },
    (() => {
      const count = focus?.count ?? result.areas.length;
      return { href: focus?.href ?? "#areas", icon: Target, value: `${count}`, unit: "", label: count === 1 ? "Focus area" : "Focus areas" };
    })(),
    { href: "#safety", icon: checks ? ShieldAlert : ShieldCheck, value: checks ? `${checks}` : "Clear", unit: "", label: checks ? `To check with a doctor` : "Safety check", warn: checks > 0 },
  ]
    .filter(Boolean)
    .slice(0, 4) as { href: string; icon: LucideIcon; value: string; unit: string; label: string; warn?: boolean }[];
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
  // "leafy greens" and "leafy greens (palak, methi)" are the same food.
  const base = (f: string) => f.replace(/\s*\(.*\)\s*$/, "").trim().toLowerCase();
  for (let n = 0; out.length < limit && n < 6; n++) {
    for (const l of lists) {
      const f = l[n];
      if (f && !/sunlight/i.test(f) && !out.some((o) => base(o) === base(f))) out.push(f);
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

const LEVEL_COLOR = { mild: COVERAGE[0], moderate: COVERAGE[1], high: COVERAGE[3] } as const;

/** What the High / Moderate / Mild label means, once above the cards. */
export function MatchLegend() {
  return (
    <p className="flex items-start gap-2 text-sm leading-relaxed text-muted">
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-teal-deep" aria-hidden />
      <span>
        The label shows how strongly your answers point to each area. It isn&rsquo;t a health test or a deficiency score.
      </span>
    </p>
  );
}

/**
 * Focus areas as picture cards: icon, name, a High / Moderate / Mild label and
 * the main reason from the person's answers — then what helps: everyday foods,
 * two simple habits, and what's in one serve of COMPLETE+. Short chips, no
 * paragraphs; the numbers for each nutrient live in "Your gaps".
 */
export function FocusAreaTiles({ areas, nutrients, primary = "india" }: { areas: ResultArea[]; nutrients?: NutrientRow[]; primary?: "india" | "global" }) {
  const servePct = (r: NutrientRow) => (primary === "global" ? r.globalPct : r.indiaPct);
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {areas.map((a, i) => {
        const Icon = AREA_ICON[a.key] ?? Target;
        const ingredients = a.ingredients.slice(0, 3).map((x) => {
          const row = nutrients?.find((r) => r.key === x.key);
          return row ? `${short(x.name)} · ${servePct(row)}%` : short(x.name);
        });
        const foods = foodsFor(a, nutrients);
        const habits = a.tips.slice(0, 2).map((t) => t.replace(/\.$/, ""));
        return (
          <li key={a.key}>
            <article className="glass flex h-full flex-col rounded-[var(--radius-glass)] p-5">
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-sage/70 text-forest">
                  <Icon className="h-5 w-5" aria-hidden />
                </span>
                <div className="min-w-0">
                  <h3 className="text-balance font-display text-xl leading-tight text-forest">{a.name}</h3>
                  <p className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
                    <span className="tabular-nums">#{i + 1}</span>
                    <LevelChip level={a.level} />
                  </p>
                </div>
              </div>
              <p className="mt-4 text-sm leading-snug text-forest">{a.reasons[0] ?? "You chose this as a focus area"}</p>
              {(ingredients.length > 0 || foods.length > 0 || habits.length > 0) && (
                <div className="mt-4 space-y-2.5 border-t border-line/50 pt-4" aria-label={`What helps with ${a.name}`}>
                  <WorksRow label="Foods that help" icon={Salad} items={foods} />
                  <WorksRow label="Simple habits" icon={Footprints} items={habits} tone="plain" />
                  <WorksRow label="In one serve of COMPLETE+" icon={Pill} items={ingredients} />
                </div>
              )}
            </article>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Ingredients that work for more than one of the person's focus areas — one
 * serve covers them all at once. Shown once, under the focus-area cards.
 */
export function CommonIngredients({ items, nutrients, primary = "india" }: { items: CommonIngredient[]; nutrients?: NutrientRow[]; primary?: "india" | "global" }) {
  if (!items.length) return null;
  const servePct = (r: NutrientRow) => (primary === "global" ? r.globalPct : r.indiaPct);
  return (
    <section aria-labelledby="common-ingredients-heading" className="glass rounded-[var(--radius-glass)] p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-sage/70 text-forest">
          <Layers className="h-5 w-5" aria-hidden />
        </span>
        <div>
          <h3 id="common-ingredients-heading" className="font-display text-xl leading-tight text-forest">
            Common to your focus areas
          </h3>
          <p className="mt-1 text-sm text-muted">These ingredients in COMPLETE+ support more than one of your areas at once.</p>
        </div>
      </div>
      <ul className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((c) => {
          const row = nutrients?.find((r) => r.key === c.key);
          const detail = row ? `${c.dose ? `${c.dose} · ` : ""}${servePct(row)}% of your daily need` : c.dose;
          return (
            <li key={c.key} className="rounded-2xl bg-white/55 p-3 shadow-[inset_0_0_0_1px_rgba(18,41,31,0.05)]">
              <p className="text-sm font-medium text-forest">{short(c.name)}</p>
              {detail && <p className="text-xs text-teal-deep">{detail}</p>}
              <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={`${short(c.name)} supports`}>
                {c.areas.map((n) => (
                  <li key={n} className="rounded-full bg-white/80 px-2.5 py-0.5 text-[11px] text-forest shadow-[inset_0_0_0_1px_rgba(18,41,31,0.06)]">
                    {n}
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** High / Moderate / Mild as a small coloured chip (the same everywhere in the report). */
export function LevelChip({ level }: { level: ResultArea["level"] }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/75 px-2 py-0.5 normal-case tracking-normal text-forest shadow-[inset_0_0_0_1px_rgba(18,41,31,0.08)]">
      <span className="h-2 w-2 rounded-full" style={{ background: LEVEL_COLOR[level] }} aria-hidden />
      {LEVEL[level]}
    </span>
  );
}
