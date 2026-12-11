import Image from "next/image";
import { ArrowUpRight, Leaf, Salad, Footprints, Stethoscope, Target, type LucideIcon } from "lucide-react";
import type { AssessmentResult, Evidence, ResultConcern } from "@/engine";
import type { ProductInfo } from "@/lib/kb";
import { FIT_DISCLAIMER } from "@/kb/fit";
import { AREA_ICON } from "@/components/icons";
import { concernGroups, concernIngredients, splitTips, EVIDENCE_LABEL, EVIDENCE_LEGEND, OTHER_UNMATCHED, SECTION, shortName as short, TAKING_LABEL, TAKING_NOTE, type ConcernGroup, type GroupTip } from "@/engine/concernReport";

/**
 * Summary report sections 2–4, built from the concerns the person picked for
 * each priority (content from the concern library — nutritionist-reviewed):
 * One block per priority area (its concerns merged, shared tips once):
 *   2. Foods & habits that help
 *   3. Common supplements — one or two per concern, with an evidence level
 *   4. COMPLETE+ for your priorities — each concern and its ingredients (no doses) + the shop link
 */

function SectionHeading({ n, id, title, intro }: { n: number; id: string; title: string; intro: string }) {
  return (
    <div>
      <div className="flex items-center gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-forest text-sm font-semibold text-white" aria-hidden>
          {n}
        </span>
        <h2 id={id} className="font-display text-2xl text-forest sm:text-3xl">
          {title}
        </h2>
      </div>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted">{intro}</p>
    </div>
  );
}

function GroupHeader({ g }: { g: ConcernGroup }) {
  const Icon = AREA_ICON[g.area] ?? Target;
  return (
    <div>
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-sage/70 text-forest">
          <Icon className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-teal-deep">{g.fromOther ? "From what you told us" : "Your priority"}</p>
          <h3 className="font-display text-xl leading-tight text-forest">{g.areaName}</h3>
        </div>
      </div>
      <ul className="mt-3 flex flex-wrap gap-1.5" aria-label={`Your concerns in ${g.areaName}`}>
        {g.concerns.map((c) => (
          <li key={c.key} className="rounded-full bg-white/70 px-2.5 py-1 text-xs text-forest shadow-[inset_0_0_0_1px_rgba(18,41,31,0.08)]">
            <span className="font-medium">{c.title}</span>
            {c.detail && <span className="text-muted"> · {c.detail}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ForTags({ items }: { items?: string[] }) {
  if (!items?.length) return null;
  return <span className="ml-1 whitespace-nowrap rounded-full bg-sage/60 px-2 py-0.5 text-[10px] font-medium text-teal-deep">for {items.join(" & ").toLowerCase()}</span>;
}

function Bullets({ items }: { items: string[] }) {
  return (
    <ul className="space-y-1.5">
      {items.map((t) => (
        <li key={t} className="flex gap-2 text-sm leading-snug text-forest">
          <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-teal" aria-hidden /> {t}
        </li>
      ))}
    </ul>
  );
}

/** Tips shared by every concern first, then each concern's own under a small heading. */
function List({ label, icon: Icon, items }: { label: string; icon: LucideIcon; items: GroupTip[] }) {
  const { shared, byConcern } = splitTips(items);
  return (
    <div className="rounded-2xl bg-white/55 p-4 shadow-[inset_0_0_0_1px_rgba(18,41,31,0.05)]">
      <h4 className="flex items-center gap-1.5 text-xs font-semibold text-forest">
        <Icon className="h-3.5 w-3.5 text-teal-deep" aria-hidden /> {label}
      </h4>
      <div className="mt-2 space-y-3">
        {shared.length > 0 && <Bullets items={shared} />}
        {byConcern.map((g) => (
          <div key={g.label}>
            <p className="mb-1 text-[11px] font-medium uppercase tracking-[0.1em] text-teal-deep">For {g.label.toLowerCase()}</p>
            <Bullets items={g.tips} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Section 2 — foods and habits, one block per priority area. */
export function WhatHelps({ concerns, otherGoal }: { concerns: ResultConcern[]; otherGoal?: AssessmentResult["otherGoal"] }) {
  return (
    <section id="what-helps" aria-labelledby="what-helps-heading" className="scroll-mt-24">
      <SectionHeading n={2} id="what-helps-heading" title={SECTION.helps.title} intro={SECTION.helps.intro} />
      <ul className="mt-5 grid gap-4 lg:grid-cols-2">
        {concernGroups(concerns).map((g) => (
          <li key={g.area} className="glass flex flex-col gap-4 rounded-[var(--radius-glass)] p-5 sm:p-6">
            <GroupHeader g={g} />
            <List label="Foods that help" icon={Salad} items={g.foods} />
            <List label="Habits that help" icon={Footprints} items={g.habits} />
            {g.doctorNotes.map((note) => (
              <p key={note} className="flex items-start gap-2 text-xs leading-relaxed text-muted">
                <Stethoscope className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ember-deep" aria-hidden />
                {note}
              </p>
            ))}
          </li>
        ))}
        {otherGoal && !otherGoal.matched && (
          <li className="glass flex flex-col gap-2 rounded-[var(--radius-glass)] p-5 sm:p-6">
            <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-teal-deep">You also mentioned</p>
            <h3 className="font-display text-xl leading-tight text-forest">&ldquo;{otherGoal.text}&rdquo;</h3>
            <p className="text-sm leading-relaxed text-muted">{OTHER_UNMATCHED}</p>
          </li>
        )}
      </ul>
    </section>
  );
}

const EVIDENCE: Record<Evidence, { label: string; cls: string; dots: number }> = {
  strong: { label: EVIDENCE_LABEL.strong, cls: "bg-[#e3f1ea] text-[#1f6b4f]", dots: 3 },
  moderate: { label: EVIDENCE_LABEL.moderate, cls: "bg-[#fbf0dc] text-[#8a5a12]", dots: 2 },
  weak: { label: EVIDENCE_LABEL.weak, cls: "bg-[#eef0ec] text-[#5b6658]", dots: 1 },
};

function EvidenceBadge({ level }: { level: Evidence }) {
  const e = EVIDENCE[level];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${e.cls}`}>
      <span className="flex gap-0.5" aria-hidden>
        {[0, 1, 2].map((i) => (
          <span key={i} className={`h-1.5 w-1.5 rounded-full ${i < e.dots ? "bg-current" : "bg-current opacity-25"}`} />
        ))}
      </span>
      {e.label}
    </span>
  );
}

/** Section 3 — the most common supplements, one block per priority area, with their evidence level. */
export function SupplementsPeopleUse({ concerns }: { concerns: ResultConcern[] }) {
  return (
    <section id="supplements" aria-labelledby="supplements-heading" className="scroll-mt-24">
      <SectionHeading n={3} id="supplements-heading" title={SECTION.supplements.title} intro={SECTION.supplements.intro} />
      <div className="mt-5 space-y-4">
        {concernGroups(concerns).map((g) => (
          <article key={g.area} className="glass rounded-[var(--radius-glass)] p-5 sm:p-6">
            <GroupHeader g={g} />
            <ul className="mt-4 divide-y divide-forest/10">
              {g.supplements.map((s) => (
                <li key={s.name} className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:gap-4">
                  <div className="flex items-center justify-between gap-3 sm:w-64 sm:shrink-0 sm:flex-col sm:items-start sm:justify-start">
                    <p className="text-sm font-semibold text-forest">
                      {s.name}
                      <ForTags items={s.for} />
                    </p>
                    <span className="flex flex-wrap gap-1.5">
                      <EvidenceBadge level={s.evidence} />
                      {s.taking && <span className="inline-flex items-center whitespace-nowrap rounded-full bg-sage/70 px-2.5 py-0.5 text-[11px] font-semibold text-forest">{TAKING_LABEL}</span>}
                    </span>
                  </div>
                  <p className="text-sm leading-relaxed text-muted">
                    {s.note}
                    {s.taking && <span className="mt-1 block text-xs text-forest">{TAKING_NOTE}</span>}
                  </p>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted" aria-label="Evidence levels">
        {EVIDENCE_LEGEND.map((e) => (
          <li key={e.level}>
            <strong className="font-medium text-forest">{e.level}:</strong> {e.text}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Section 4 — for each priority area, each concern and the COMPLETE+ ingredients for it (no doses here), then the shop link. */
export function CompleteForConcerns({
  concerns,
  product,
  goHref,
  safetyLevel,
}: {
  concerns: ResultConcern[];
  product: ProductInfo;
  goHref: string;
  safetyLevel: AssessmentResult["safety"]["level"];
}) {
  const count = concernIngredients(concerns).length;
  const consult = safetyLevel === "consult" || safetyLevel === "caution";

  return (
    <section id="complete" aria-labelledby="complete-heading" className="scroll-mt-24">
      <SectionHeading n={4} id="complete-heading" title={SECTION.complete.title} intro={SECTION.complete.intro(count)} />
      <div className="glass-strong mt-5 rounded-[var(--radius-glass)] p-5 sm:p-7">
        <div className="grid gap-4 sm:grid-cols-2">
          {concernGroups(concerns).map((g) => {
            const Icon = AREA_ICON[g.area] ?? Target;
            return (
              <article key={g.area} className="rounded-2xl bg-white/60 p-4">
                <h3 className="flex items-center gap-2 font-display text-lg leading-tight text-forest">
                  <Icon className="h-4 w-4 text-teal-deep" aria-hidden /> {g.areaName}
                </h3>
                <ul className="mt-3 space-y-3">
                  {g.concerns.map((c) => (
                    <li key={c.key}>
                      <p className="text-xs font-semibold text-forest">{c.title}</p>
                      <ul className="mt-1.5 flex flex-wrap gap-1.5" aria-label={`COMPLETE+ ingredients for ${c.title}`}>
                        {c.ingredients.map((ing) => (
                          <li key={ing.key} className="inline-flex items-center gap-1.5 rounded-full bg-sage/60 py-0.5 pl-0.5 pr-2.5 text-xs text-forest">
                            <span className="relative h-5 w-5 shrink-0 overflow-hidden rounded-full bg-white">
                              {ing.image ? <Image src={ing.image} alt="" fill sizes="20px" className="object-cover" /> : <Leaf className="absolute inset-0 m-auto h-3 w-3 text-teal" aria-hidden />}
                            </span>
                            {short(ing.name)}
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>

        <div className="mt-6 flex flex-col gap-4 border-t border-forest/10 pt-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            {product.image && (
              <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-2xl bg-white">
                <Image src={product.image} alt="" fill sizes="56px" className="object-contain" />
              </div>
            )}
            <div>
              <p className="font-display text-lg leading-tight text-forest">{product.title}</p>
              {product.priceFrom ? <p className="text-sm text-muted">From ₹{product.priceFrom.toLocaleString("en-IN")}</p> : null}
            </div>
          </div>
          <a href={goHref} className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-forest px-6 text-sm font-medium text-white hover:bg-forest-soft">
            View COMPLETE+ on fuyl.in <ArrowUpRight className="h-4 w-4" aria-hidden />
          </a>
        </div>
        {consult && <p className="mt-3 text-sm font-medium text-ember-deep">Please check with your doctor before starting — see the safety note above.</p>}
        <p className="mt-3 text-xs leading-relaxed text-muted">{FIT_DISCLAIMER}</p>
      </div>
    </section>
  );
}
