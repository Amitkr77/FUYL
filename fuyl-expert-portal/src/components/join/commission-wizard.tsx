"use client";

import { ArrowLeft, ArrowRight, Check, ChevronDown, Lightbulb, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useSafeTransition } from "@/components/use-action";
import { planProducts } from "@/lib/commission";
import type { CommissionPlan, ProductTerms } from "@/lib/domain/types";
import { inr } from "@/lib/format";
import { planChanges } from "@/lib/plan-text";
import { PRODUCTS, productName, type ProductId } from "@/lib/products";
import { cn } from "@/lib/utils";
import { saveMyCommercials } from "@/server/signup-actions";
import { HowYouEarn } from "./how-you-earn";

/**
 * The expert's commission, one question at a time. Every answer starts on
 * FUYL's standard and can be changed; the side panel explains the question
 * and works out an example at the shop's real prices. Answers are saved as
 * the expert moves on, through the same action the admin review reads.
 */

type Repeat = "same" | "first_only" | "none_after";
type Fee = "flat" | "percent";
type Num = number | "";
interface ProductDraft {
  on: boolean;
  feeType: Fee;
  rate: Num;
  repeat: Repeat;
  months: Num;
  codeRequired: boolean;
}
interface Draft {
  products: Record<ProductId, ProductDraft>;
  discount: Num;
  holdDays: number;
  minPayout: Num;
}

const OFF: Record<ProductId, ProductDraft> = {
  complete: { on: true, feeType: "percent", rate: 10, repeat: "same", months: 6, codeRequired: false },
  shaker: { on: false, feeType: "flat", rate: 20, repeat: "first_only", months: 6, codeRequired: true },
};

function draftOf(plan: CommissionPlan | null, fallback?: CommissionPlan | null): Draft {
  const blocks = plan ? planProducts(plan) : [];
  const fb = fallback ? planProducts(fallback) : [];
  const products = {} as Record<ProductId, ProductDraft>;
  for (const p of PRODUCTS) {
    const t = blocks.find((b) => b.product === p.id);
    const seed = t ?? fb.find((b) => b.product === p.id);
    products[p.id] = seed
      ? {
          on: Boolean(t),
          feeType: seed.feeType === "flat" ? "flat" : "percent",
          rate: seed.own,
          repeat: seed.repeat.kind === "first_only" || seed.repeat.kind === "none_after" ? seed.repeat.kind : "same",
          months: seed.repeat.kind === "none_after" ? seed.repeat.months : 6,
          codeRequired: seed.codeRequired,
        }
      : { ...OFF[p.id], on: false };
  }
  return { products, discount: plan?.customerDiscountPercent ?? 10, holdDays: plan?.holdDays ?? 7, minPayout: plan?.minPayout ?? 500 };
}

const n = (v: Num) => (v === "" ? 0 : v);

function termsOf(id: ProductId, d: ProductDraft): ProductTerms {
  const repeat = d.repeat === "none_after" ? { kind: "none_after" as const, months: n(d.months) } : { kind: d.repeat };
  return { product: id, feeType: d.feeType, own: n(d.rate), fuylLead: n(d.rate), repeat, codeRequired: d.codeRequired };
}

/** The draft as a plan, for the summary and the list of changes. */
function planOf(d: Draft, base: CommissionPlan): CommissionPlan {
  const products = PRODUCTS.filter((p) => d.products[p.id].on).map((p) => termsOf(p.id, d.products[p.id]));
  return { ...base, products, customerDiscountPercent: n(d.discount), holdDays: d.holdDays, minPayout: n(d.minPayout) };
}

function formOf(d: Draft): FormData {
  const fd = new FormData();
  for (const p of PRODUCTS) {
    const x = d.products[p.id];
    if (!x.on) continue;
    fd.append("products", p.id);
    fd.set(`p_${p.id}_feeType`, x.feeType);
    fd.set(`p_${p.id}_own`, String(x.rate));
    fd.set(`p_${p.id}_repeatKind`, x.repeat);
    fd.set(`p_${p.id}_months`, String(x.repeat === "none_after" ? x.months : 0));
    if (x.codeRequired) fd.set(`p_${p.id}_codeRequired`, "on");
  }
  fd.set("customerDiscountPercent", String(d.discount));
  fd.set("payoutFrequency", "monthly");
  fd.set("holdDays", String(d.holdDays));
  fd.set("minPayout", String(d.minPayout));
  return fd;
}

/* ------------------------------ Small pieces ------------------------------ */

function Choice<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; title: string; desc?: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-3">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={cn("flex items-start gap-3 rounded-2xl border p-4 text-left transition-colors", on ? "border-forest/40 bg-mint/50" : "border-line bg-white/80 hover:border-sage")}
          >
            <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2", on ? "border-forest" : "border-muted-foreground/40")}>{on ? <span className="size-2.5 rounded-full bg-forest" /> : null}</span>
            <span>
              <span className="block text-[16px] font-semibold">{o.title}</span>
              {o.desc ? <span className="mt-0.5 block text-[14px] text-muted-foreground">{o.desc}</span> : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function Amount({ id, value, onChange, prefix, suffix, label }: { id: string; value: Num; onChange: (v: Num) => void; prefix?: string; suffix?: string; label: string }) {
  return (
    <div className="flex max-w-xs items-center rounded-2xl border border-line bg-white/90 px-4 focus-within:border-forest/50">
      {prefix ? <span className="text-[22px] text-muted-foreground">{prefix}</span> : null}
      <input
        id={id}
        aria-label={label}
        inputMode="decimal"
        type="number"
        min={0}
        step="any"
        value={value}
        onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))}
        className="h-16 w-full min-w-0 bg-transparent px-2 text-[26px] font-semibold outline-none"
      />
      {suffix ? <span className="text-[18px] text-muted-foreground">{suffix}</span> : null}
    </div>
  );
}

function Standard({ text, differs, onUse }: { text: string; differs: boolean; onUse: () => void }) {
  return (
    <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-muted-foreground">
      <span>
        FUYL&apos;s standard: <strong className="text-foreground">{text}</strong>
      </span>
      {differs ? (
        <button type="button" onClick={onUse} className="inline-flex min-h-9 items-center gap-1 font-medium text-pine hover:underline">
          <RotateCcw className="size-3.5" aria-hidden /> Use the standard
        </button>
      ) : (
        <span className="inline-flex items-center gap-1 text-mint-ink">
          <Check className="size-3.5" aria-hidden /> You&apos;re on the standard
        </span>
      )}
    </p>
  );
}

const repeatText = (r: Repeat, months: Num) => (r === "same" ? "Every time they order" : r === "first_only" ? "Only their first order" : `For ${n(months)} months after their first order`);
const feeText = (f: Fee) => (f === "flat" ? "A fixed amount per unit" : "A share of the price (%)");
const rateText = (d: ProductDraft) => (d.feeType === "flat" ? `${inr(n(d.rate))} per unit` : `${n(d.rate)}% of the price`);

/* --------------------------------- Wizard --------------------------------- */

type Step = { key: string; product?: ProductId };

export function CommissionWizard({
  plan,
  standard,
  prices,
  tds,
  accepted,
  onSaved,
  onEditing,
  onDone,
}: {
  plan: CommissionPlan | null;
  standard: CommissionPlan | null;
  prices: Record<ProductId, number>;
  tds: { percent: number; threshold: number };
  accepted: boolean;
  onSaved?: () => void;
  /** True while there are answers not saved yet (accepting waits for them). */
  onEditing?: (on: boolean) => void;
  /** After the review: move on to the rules. */
  onDone?: () => void;
}) {
  const base = useMemo(() => plan ?? standard ?? null, [plan, standard]);
  const std = useMemo(() => draftOf(standard, standard), [standard]);
  const own = Boolean(plan?.customFor);
  const byFuyl = own && Boolean(plan?.adjustedAt) && !plan?.proposedAt;
  const [d, setD] = useState<Draft>(() => draftOf(base, standard));
  const [saved, setSaved] = useState(() => JSON.stringify(draftOf(base, standard)));
  const dirty = JSON.stringify(d) !== saved;
  const [pending, start] = useSafeTransition();
  const head = useRef<HTMLDivElement>(null);

  useEffect(() => onEditing?.(dirty), [dirty, onEditing]);

  const steps: Step[] = [
    { key: "fee", product: "complete" },
    { key: "rate", product: "complete" },
    { key: "repeat", product: "complete" },
    { key: "code", product: "complete" },
    { key: "shaker" },
    ...(d.products.shaker.on ? (["fee", "rate", "repeat", "code"] as const).map((key) => ({ key, product: "shaker" as ProductId })) : []),
    { key: "discount" },
    { key: "review" },
  ];
  const [i, setI] = useState(() => (own || accepted ? steps.length - 1 : 0));
  const at = Math.min(i, steps.length - 1);
  const step = steps[at];
  const questions = steps.length - 1;
  const pid = step.product;
  const pd = pid ? d.products[pid] : undefined;
  const pname = pid ? productName(pid) : "";

  const setP = (id: ProductId, patch: Partial<ProductDraft>) => setD((x) => ({ ...x, products: { ...x.products, [id]: { ...x.products[id], ...patch } } }));

  // What's wrong with the current answer, if anything.
  const problem = (() => {
    if (pd && step.key === "rate") {
      if (pd.rate === "") return "Enter an amount.";
      if (pd.rate < 0) return "It can't be negative.";
      if (pd.feeType === "flat" && pd.rate > 10000) return "A fixed amount can be at most ₹10,000 a unit.";
      if (pd.feeType === "percent" && pd.rate > 50) return "A share can be at most 50%.";
    }
    if (pd && step.key === "repeat" && pd.repeat === "none_after" && (pd.months === "" || pd.months < 1 || pd.months > 60)) return "Enter between 1 and 60 months.";
    if (step.key === "discount" && (d.discount === "" || d.discount < 0 || d.discount > 50)) return "Enter a discount between 0% and 50%.";
    if (step.key === "review" && (d.minPayout === "" || d.minPayout < 0 || d.minPayout > 100000)) return "Enter a minimum payout between ₹0 and ₹1,00,000.";
    return null;
  })();

  const save = (then?: () => void) => {
    if (!dirty) return then?.();
    const snapshot = JSON.stringify(d);
    start(async () => {
      const r = await saveMyCommercials(formOf(d));
      if (!r.ok) return void toast.error(r.error);
      setSaved(snapshot);
      onSaved?.();
      then?.();
    });
  };
  const go = (to: number) => {
    setI(Math.max(0, Math.min(steps.length - 1, to)));
    head.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const next = () => save(() => go(at + 1));

  const draftPlan = base ? planOf(d, base) : null;
  const changes = standard && draftPlan ? planChanges(standard, draftPlan) : [];

  /* ----------------------------- The worked example ----------------------------- */
  const example = (id: ProductId) => {
    const t = d.products[id];
    const price = prices[id];
    const disc = n(d.discount);
    const pays = Math.round(price * (1 - disc / 100));
    const earn = t.feeType === "flat" ? n(t.rate) : Math.round((price * n(t.rate)) / 100);
    if (!t.on) return [`You don't earn on the ${productName(id)}.`];
    return [
      `A customer buys 1 ${productName(id)} (${inr(price)}) with your code.`,
      disc ? `They pay ${inr(pays)}, saving ${disc}%.` : `They pay ${inr(price)}.`,
      `You earn ${inr(earn)}.`,
      t.repeat === "same"
        ? `If they order again, you earn ${inr(earn)} again, every time.`
        : t.repeat === "first_only"
          ? "If they order again, you don't earn on it."
          : `If they order again within ${n(t.months)} months of their first order, you earn ${inr(earn)} again. After that, you don't.`,
      t.codeRequired ? "If they buy through your link without your code, you don't earn on it." : `If they buy through your link without your code, you still earn ${inr(earn)}.`,
    ];
  };

  const explain: Record<string, string> = {
    fee: `Choose how FUYL pays you for each ${pname} your customers buy. A fixed amount stays the same whatever the price. A share is a % of the price (${inr(pid ? prices[pid] : 0)}) before your customer's discount.`,
    rate:
      pd?.feeType === "flat"
        ? `What you earn for each ${pname} your customers buy. Two units means twice this.`
        : `Your % of the ${pname}'s price (${inr(pid ? prices[pid] : 0)}), worked out before your customer's discount.`,
    repeat: "Many customers order again. Choose whether you earn on their later orders too.",
    code: "Customers can buy with your discount code, or by opening your link. Choose whether an order through your link without the code still counts for you. Customers FUYL sends you from Free Consultations always count.",
    shaker: `The ${productName("shaker")} (${inr(prices.shaker)}) is often bought with Complete+. Choose whether you also want to earn on it.`,
    discount: "How much your customers save when they use your code. A bigger discount can help you sell; FUYL reviews it with your application.",
    review: "Check your answers. Anything different from FUYL's standard is listed, and FUYL reviews it with your application.",
  };

  /* ------------------------------- The question ------------------------------- */
  let question: React.ReactNode = null;
  if (pid && pd && step.key === "fee") {
    question = (
      <>
        <h4 className="text-[20px] font-semibold">How do you want to be paid for the {pname}?</h4>
        <div className="mt-4">
          <Choice
            label="How you're paid"
            value={pd.feeType}
            onChange={(v) => setP(pid, { feeType: v, rate: v === std.products[pid].feeType ? std.products[pid].rate : v === "flat" ? 100 : 10 })}
            options={[
              { value: "flat", title: "A fixed amount per unit", desc: `For example ${inr(150)} for every ${pname} sold.` },
              { value: "percent", title: "A share of the price", desc: `For example 10% of ${inr(prices[pid])}.` },
            ]}
          />
        </div>
        <Standard text={feeText(std.products[pid].feeType)} differs={pd.feeType !== std.products[pid].feeType} onUse={() => setP(pid, { feeType: std.products[pid].feeType, rate: std.products[pid].rate })} />
      </>
    );
  } else if (pid && pd && step.key === "rate") {
    question = (
      <>
        <h4 className="text-[20px] font-semibold">{pd.feeType === "flat" ? `How much for each ${pname}?` : `What share of the ${pname}'s price?`}</h4>
        <div className="mt-4">
          <Amount id={`rate-${pid}`} label={pd.feeType === "flat" ? "Amount per unit in rupees" : "Share of the price in percent"} value={pd.rate} onChange={(v) => setP(pid, { rate: v })} prefix={pd.feeType === "flat" ? "₹" : undefined} suffix={pd.feeType === "flat" ? "per unit" : "%"} />
        </div>
        {std.products[pid].feeType === pd.feeType ? (
          <Standard text={rateText(std.products[pid])} differs={pd.rate !== std.products[pid].rate} onUse={() => setP(pid, { rate: std.products[pid].rate })} />
        ) : (
          <p className="mt-4 text-[14px] text-muted-foreground">FUYL&apos;s standard is {rateText(std.products[pid])}.</p>
        )}
      </>
    );
  } else if (pid && pd && step.key === "repeat") {
    question = (
      <>
        <h4 className="text-[20px] font-semibold">When the same customer orders again, do you earn?</h4>
        <div className="mt-4">
          <Choice
            label="Repeat orders"
            value={pd.repeat}
            onChange={(v) => setP(pid, { repeat: v })}
            options={[
              { value: "same", title: "Yes, every time they order" },
              { value: "first_only", title: "Only on their first order" },
              { value: "none_after", title: "Yes, for a set number of months", desc: "Counted from their first order." },
            ]}
          />
        </div>
        {pd.repeat === "none_after" ? (
          <div className="mt-4">
            <p className="mb-2 text-[15px] font-medium">For how many months?</p>
            <Amount id={`months-${pid}`} label="Months" value={pd.months} onChange={(v) => setP(pid, { months: v })} suffix="months" />
          </div>
        ) : null}
        <Standard
          text={repeatText(std.products[pid].repeat, std.products[pid].months)}
          differs={pd.repeat !== std.products[pid].repeat || (pd.repeat === "none_after" && pd.months !== std.products[pid].months)}
          onUse={() => setP(pid, { repeat: std.products[pid].repeat, months: std.products[pid].months })}
        />
      </>
    );
  } else if (pid && pd && step.key === "code") {
    question = (
      <>
        <h4 className="text-[20px] font-semibold">Should only orders with your code count?</h4>
        <div className="mt-4">
          <Choice
            label="Code required"
            value={pd.codeRequired ? "yes" : "no"}
            onChange={(v) => setP(pid, { codeRequired: v === "yes" })}
            options={[
              { value: "yes", title: "Yes, only orders with my code", desc: "The customer must type or apply your code at checkout." },
              { value: "no", title: "No, my link counts too", desc: "Orders through your link count even without the code." },
            ]}
          />
        </div>
        <Standard text={std.products[pid].codeRequired ? "Only orders with your code" : "Your code or your link"} differs={pd.codeRequired !== std.products[pid].codeRequired} onUse={() => setP(pid, { codeRequired: std.products[pid].codeRequired })} />
      </>
    );
  } else if (step.key === "shaker") {
    question = (
      <>
        <h4 className="text-[20px] font-semibold">Do you also want to earn on the {productName("shaker")}?</h4>
        <div className="mt-4">
          <Choice
            label="Shaker Bottle"
            value={d.products.shaker.on ? "yes" : "no"}
            onChange={(v) => setP("shaker", { on: v === "yes" })}
            options={[
              { value: "yes", title: "Yes", desc: "The next few questions set how." },
              { value: "no", title: "No, just Complete+" },
            ]}
          />
        </div>
        <Standard text={std.products.shaker.on ? "Yes" : "No"} differs={d.products.shaker.on !== std.products.shaker.on} onUse={() => setP("shaker", { ...std.products.shaker })} />
      </>
    );
  } else if (step.key === "discount") {
    question = (
      <>
        <h4 className="text-[20px] font-semibold">How much do your customers save with your code?</h4>
        <div className="mt-4">
          <Amount id="discount" label="Customer discount in percent" value={d.discount} onChange={(v) => setD((x) => ({ ...x, discount: v }))} suffix="% off" />
        </div>
        <Standard text={`${n(std.discount)}% off`} differs={d.discount !== std.discount} onUse={() => setD((x) => ({ ...x, discount: std.discount }))} />
      </>
    );
  } else if (step.key === "review" && draftPlan) {
    question = (
      <>
        <h4 className="text-[20px] font-semibold">Your commission, in short</h4>
        {changes.length ? (
          <div className="mt-4 rounded-xl bg-dusk/60 p-4 text-[15px] text-dusk-ink">
            <p className="font-semibold">{byFuyl && !dirty ? "FUYL changed your commission" : "Different from FUYL's standard"}</p>
            <ul className="mt-2 grid gap-1">
              {changes.map((c) => (
                <li key={c} className="flex gap-2">
                  <span aria-hidden>•</span>
                  {c}
                </li>
              ))}
            </ul>
            <p className="mt-2">FUYL reviews {byFuyl && !dirty ? "these with you" : "these with your application"}.</p>
          </div>
        ) : (
          <p className="mt-4 inline-flex items-center gap-2 rounded-xl bg-mint/50 px-4 py-3 text-[15px] text-mint-ink">
            <Check className="size-4" aria-hidden /> You&apos;re on FUYL&apos;s standard terms.
          </p>
        )}
        <div className="mt-5">
          <HowYouEarn plan={draftPlan} tds={tds} />
        </div>
        <details className="group mt-5 rounded-xl border border-line bg-white/60">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-[15px] font-medium [&::-webkit-details-marker]:hidden">
            When you get paid <span className="font-normal text-muted-foreground">(usually kept as is)</span>
            <ChevronDown className="size-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <div className="space-y-5 border-t border-line p-4">
            <div>
              <p className="text-[15px] font-semibold">Return window after delivery</p>
              <p className="mb-3 text-[14px] text-muted-foreground">Commission becomes final once this has passed, in case the customer returns the order. FUYL&apos;s standard: {std.holdDays} days.</p>
              <div role="radiogroup" aria-label="Return window" className="flex flex-wrap gap-2">
                {[7, 10, 15].map((v) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={d.holdDays === v}
                    onClick={() => setD((x) => ({ ...x, holdDays: v }))}
                    className={cn("h-11 rounded-xl border px-4 text-[15px]", d.holdDays === v ? "border-forest/40 bg-mint/50 font-semibold" : "border-line bg-white/80")}
                  >
                    {v} days
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="text-[15px] font-semibold">Minimum payout</p>
              <p className="mb-3 text-[14px] text-muted-foreground">FUYL pays monthly once you&apos;ve earned at least this much; less carries over. FUYL&apos;s standard: {inr(n(std.minPayout))}.</p>
              <Amount id="minPayout" label="Minimum payout in rupees" value={d.minPayout} onChange={(v) => setD((x) => ({ ...x, minPayout: v }))} prefix="₹" />
            </div>
          </div>
        </details>
        {changes.length ? (
          <button type="button" disabled={pending} onClick={() => setD(std)} className="mt-4 inline-flex min-h-10 items-center gap-1.5 text-[15px] font-medium text-muted-foreground hover:text-foreground hover:underline">
            <RotateCcw className="size-4" aria-hidden /> Use FUYL&apos;s standard terms for everything
          </button>
        ) : null}
      </>
    );
  }

  const exampleFor: ProductId[] = pid ? [pid] : step.key === "shaker" ? ["shaker"] : PRODUCTS.filter((p) => d.products[p.id].on).map((p) => p.id);

  return (
    <div ref={head} className="scroll-mt-24">
      {accepted ? <p className="mb-4 rounded-xl bg-ember-wash p-3 text-[15px] text-ember-ink">You&apos;ve accepted already. If you change an answer, you&apos;ll accept again in part 3.</p> : null}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[14px] font-medium text-muted-foreground">{step.key === "review" ? "Review" : `Question ${at + 1} of ${questions}`}</p>
        <p className="text-[13px] text-muted-foreground" aria-live="polite">
          {pending ? "Saving…" : dirty ? "Not saved yet" : "Saved"}
        </p>
      </div>
      <div className="mb-5 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div className="h-full rounded-full bg-forest transition-all" style={{ width: `${Math.round(((at + 1) / steps.length) * 100)}%` }} />
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          {pid && step.key !== "review" ? <p className="mb-1 text-[14px] font-medium text-pine">{pname}</p> : null}
          {question}
          {problem ? (
            <p role="alert" className="mt-3 text-[14px] font-medium text-ember-ink">
              {problem}
            </p>
          ) : null}
        </div>

        <aside className="min-w-0 space-y-4">
          <div className="rounded-2xl bg-muted/60 p-4">
            <p className="mb-1 inline-flex items-center gap-1.5 text-[14px] font-semibold">
              <Lightbulb className="size-4 text-pine" aria-hidden /> What this means
            </p>
            <p className="text-[15px] leading-relaxed text-muted-foreground">{explain[step.key]}</p>
          </div>
          {exampleFor.map((id) => (
                <div key={id} className="rounded-2xl border border-line bg-white/80 p-4" data-testid="example">
                  <p className="mb-2 text-[14px] font-semibold">{step.key === "review" ? `Example: ${productName(id)}` : "Example"}</p>
                  <ul className="space-y-1.5 text-[15px]">
                    {example(id).map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </div>
              ))}
        </aside>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <Button type="button" variant="ghost" size="xl" disabled={pending || at === 0} onClick={() => go(at - 1)} className="rounded-xl">
          <ArrowLeft className="size-4" aria-hidden /> Back
        </Button>
        {step.key === "review" ? (
          <Button type="button" size="xl" disabled={pending || Boolean(problem)} onClick={() => save(() => onDone?.())} className="rounded-xl">
            {pending ? "Saving…" : "Looks good, continue to the rules"} <ArrowRight className="size-4" aria-hidden />
          </Button>
        ) : (
          <Button type="button" size="xl" disabled={pending || Boolean(problem)} onClick={next} className="rounded-xl">
            {pending ? "Saving…" : "Next"} <ArrowRight className="size-4" aria-hidden />
          </Button>
        )}
      </div>
    </div>
  );
}
