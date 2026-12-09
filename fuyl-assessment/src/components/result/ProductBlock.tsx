import Image from "next/image";
import { ArrowUpRight, Leaf, Target } from "lucide-react";
import type { AssessmentResult, ResultArea } from "@/engine";
import type { ProductInfo } from "@/lib/kb";
import { AREA_FIT, FIT_DISCLAIMER } from "@/kb/fit";
import { AREA_ICON } from "@/components/icons";
import { HOW_TO_USE, TIMELINE } from "@/kb/copy";

const joinNames = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const short = (n: string) => n.replace(/\s*\(.*\)$/, "");

/**
 * The one place the product is described: what it is, how it fits each focus
 * area, how to take it, and the link — after the safety check, never before.
 */
export function ProductBlock({
  product,
  areas,
  ingredientCount,
  safetyLevel,
  goHref,
  id = "product",
}: {
  product: ProductInfo;
  areas: ResultArea[];
  ingredientCount: number;
  safetyLevel: AssessmentResult["safety"]["level"];
  goHref: string;
  id?: string;
}) {
  const lines = areas
    .map((a) => {
      const fit = AREA_FIT[a.key] ?? { support: `${a.name.toLowerCase()} support` };
      const names = a.ingredients.slice(0, 3).map((i) => short(i.name));
      return names.length ? { key: a.key, title: a.name, text: `${joinNames(names)} for ${fit.support}.` } : null;
    })
    .filter(Boolean) as { key: string; title: string; text: string }[];
  const consult = safetyLevel === "consult" || safetyLevel === "caution";

  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="glass-strong scroll-mt-24 rounded-[var(--radius-glass)] p-6 sm:p-8">
      <p className="text-xs font-medium uppercase tracking-[0.2em] text-teal-deep">If you&rsquo;d like support</p>
      <div className="mt-4 flex items-start gap-4">
        <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl bg-gradient-to-br from-sage/70 to-cream">
          {product.image ? <Image src={product.image} alt={product.title} fill sizes="80px" className="object-contain p-1.5" /> : <Leaf className="absolute inset-0 m-auto h-7 w-7 text-teal" aria-hidden />}
        </div>
        <div className="min-w-0">
          <h2 id={`${id}-heading`} className="font-display text-2xl leading-tight text-forest">
            {product.title}
          </h2>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted">
            One daily 10 g serve with the {ingredientCount} nutrients and botanicals listed for your focus areas, plus a base of greens, berries, vitamins and minerals.
          </p>
        </div>
      </div>

      {lines.length > 0 && (
        <div className="mt-6">
          <h3 className="text-sm font-medium text-forest">How it fits your focus areas</h3>
          <ul className="mt-3 space-y-2.5">
            {lines.map((l) => {
              const Icon = AREA_ICON[l.key] ?? Target;
              return (
                <li key={l.key} className="flex gap-3 text-sm leading-relaxed text-forest">
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-teal-deep" aria-hidden />
                  <span>
                    <strong className="font-semibold">{l.title}:</strong> {l.text}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <details className="group mt-5 rounded-2xl bg-white/50 px-4 py-3">
        <summary className="cursor-pointer list-none text-sm font-medium text-teal-deep">
          <span className="group-open:hidden">How to take it &amp; what to expect</span>
          <span className="hidden group-open:inline">Hide</span>
        </summary>
        <ol className="mt-3 space-y-2 text-sm text-muted">
          {HOW_TO_USE.map((s, i) => (
            <li key={s.title}>
              <strong className="font-medium text-forest">
                {i + 1}. {s.title}
              </strong>{" "}
              — {s.body}
            </li>
          ))}
        </ol>
        <ul className="mt-3 space-y-1.5 border-t border-line/50 pt-3 text-sm text-muted">
          {TIMELINE.map((t) => (
            <li key={t.when}>
              <strong className="font-medium text-forest">{t.when}:</strong> {t.body}
            </li>
          ))}
        </ul>
      </details>

      <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
        <a href={goHref} className="inline-flex h-12 items-center gap-2 rounded-full bg-forest px-7 text-[15px] font-medium text-white shadow-[0_12px_30px_-12px_rgba(18,41,31,0.6)] hover:bg-forest-soft">
          View COMPLETE+ on fuyl.in <ArrowUpRight className="h-4 w-4" aria-hidden />
        </a>
        <span className="text-sm text-muted">From ₹{product.priceFrom.toLocaleString("en-IN")}</span>
      </div>
      <p className="mt-4 text-xs leading-relaxed text-muted">{FIT_DISCLAIMER}</p>
      {consult && <p className="mt-2 text-sm font-medium text-ember-deep">Please check with your doctor before starting — see the safety note above.</p>}
    </section>
  );
}
