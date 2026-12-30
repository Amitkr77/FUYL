"use client";

import Link from "next/link";
import { ArrowRight, Images, MessageCircleQuestion, Play, RotateCcw, Workflow, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useSafeTransition } from "@/components/use-action";
import { planProducts } from "@/lib/commission";
import type { CommissionPlan, Practice, ProductTerms } from "@/lib/domain/types";
import { inr } from "@/lib/format";
import type { PracticeAnswers, PracticeQuestionId } from "@/lib/score";
import { cn } from "@/lib/utils";
import { backToOffer, requestOffer, suggestChanges } from "@/server/offer-actions";

/**
 * The offer flow in signup: "About your practice" → the offer at the rate
 * the score gives → accept, or suggest changes for FUYL to review.
 */

export interface PracticeQuestionView {
  id: PracticeQuestionId;
  question: string;
  options: string[];
}

const LIME = "text-[#dfe8c6]";

/** What one box earns under these terms, in rupees. */
function perBox(t: ProductTerms | undefined, price: number): number {
  if (!t) return 0;
  return t.feeType === "flat" ? t.own : Math.round((price * t.own) / 100);
}

/* ------------------------------ About your practice ------------------------------ */

export function PracticeForm({ questions, practice, onDone, onCancel }: { questions: PracticeQuestionView[]; practice?: Practice; onDone: () => void; onCancel?: () => void }) {
  const [answers, setAnswers] = useState<Partial<PracticeAnswers>>(practice?.answers ?? {});
  const [workLink, setWorkLink] = useState(practice?.workLink ?? "");
  const [pending, start] = useSafeTransition();
  const answered = questions.every((q) => typeof answers[q.id] === "number");

  const send = () =>
    start(async () => {
      const r = await requestOffer({ answers, workLink });
      if (!r.ok) return void toast.error(r.error);
      toast.success("Saved");
      onDone();
    });

  return (
    <section className="rounded-[24px] bg-white p-5 shadow-[0_1px_0_rgb(19_41_31/0.06)] ring-1 ring-line sm:p-8" aria-labelledby="practice-title">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="practice-title" className="text-[26px] font-semibold tracking-tight">
          About your practice
        </h3>
        <p className="text-[15px] text-muted-foreground">Required</p>
      </div>
      <div className="mt-6 space-y-7">
        {questions.map((q) => (
          <fieldset key={q.id}>
            <legend className="mb-3 text-[17px] font-semibold">{q.question}</legend>
            <div role="radiogroup" aria-label={q.question} className="grid gap-3 sm:grid-cols-3">
              {q.options.map((label, i) => {
                const on = answers[q.id] === i;
                return (
                  <button
                    key={label}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setAnswers((a) => ({ ...a, [q.id]: i }))}
                    className={cn("min-h-16 rounded-2xl border px-4 py-3 text-center text-[16px] leading-snug transition-colors", on ? "border-forest bg-forest text-white" : "border-line bg-white hover:border-sage")}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </fieldset>
        ))}
        <div>
          <label htmlFor="workLink" className="mb-3 block text-[17px] font-semibold">
            Where can we see your work?
          </label>
          <input
            id="workLink"
            value={workLink}
            onChange={(e) => setWorkLink(e.target.value)}
            maxLength={200}
            placeholder="Website, Google listing or Instagram"
            className="h-14 w-full rounded-2xl border border-line bg-white px-4 text-[16px] outline-none focus:border-forest/60"
          />
        </div>
      </div>
      <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
        <Button size="xl" className="h-14 rounded-full px-7 text-[17px]" disabled={pending || !answered || workLink.trim().length < 3} onClick={send}>
          {pending ? "Saving…" : "Save and continue"}
        </Button>
        {onCancel ? (
          <button type="button" onClick={onCancel} className="text-[15px] font-medium text-pine hover:underline">
            Cancel
          </button>
        ) : null}
      </div>
    </section>
  );
}

/* ---------------------------------- The offer ---------------------------------- */

export function OfferView({
  plan,
  price,
  tds,
  consultationsOptIn,
  offerNote,
  editable,
  onSuggest,
  onAccept,
  howItWorksHref,
}: {
  plan: CommissionPlan;
  price: number;
  tds: { percent: number; threshold: number };
  consultationsOptIn: boolean;
  offerNote?: string;
  editable: boolean;
  onSuggest: () => void;
  onAccept: () => void;
  howItWorksHref: string;
}) {
  const complete = planProducts(plan).find((p) => p.product === "complete");
  const rate = perBox(complete, price);
  const [clients, setClients] = useState(10);
  const [boxes, setBoxes] = useState<1 | 2>(2);
  const monthly = clients * boxes * rate;
  const discount = plan.customerDiscountPercent;
  const asked = Boolean(plan.proposedAt);
  const offered = plan.offer?.rate;
  const repeat = complete?.repeat ?? { kind: "same" as const };
  const [pending, start] = useSafeTransition();
  const back = () =>
    start(async () => {
      const r = await backToOffer();
      if (!r.ok) return void toast.error(r.error);
      toast.success(r.message ?? "Done");
    });

  const rateLabel = complete?.feeType === "percent" ? `${complete.own}%` : inr(rate);
  const ladder =
    repeat.kind === "first_only"
      ? [["First box", `+${inr(rate)}`, "dark"], ["Every box after that", inr(0), "light"]]
      : repeat.kind === "none_after"
        ? [["First box", `+${inr(rate)}`, "dark"], ["Second box", `+${inr(rate)}`, "dark"], [`Every box for ${repeat.months} months`, `+${inr(rate)} each`, "light"]]
        : [["First box", `+${inr(rate)}`, "dark"], ["Second box", `+${inr(rate)}`, "dark"], ["Third box", `+${inr(rate)}`, "dark"], ["Every box after that", `+${inr(rate)} each`, "light"]];

  return (
    <div className="space-y-8">
      <section className="rounded-[24px] bg-mint p-5 text-mint-ink ring-1 ring-sage/50 sm:p-6" aria-labelledby="how-title" data-testid="how-it-works-banner">
        <div className="flex flex-wrap items-center gap-4">
          <Link href={`${howItWorksHref}&tab=videos`} aria-label="Play the videos" className="grid size-14 shrink-0 place-items-center rounded-full bg-forest text-white transition-transform hover:scale-105 motion-reduce:transition-none">
            <Play className="ml-0.5 size-6 fill-white" aria-hidden />
          </Link>
          <div className="min-w-0 flex-1">
            <h4 id="how-title" className="text-[20px] font-semibold">
              See how it works
            </h4>
            <p className="text-[15px]">Not sure about something? Watch, follow the flowchart or find your question before you decide.</p>
          </div>
          <Link
            href={`${howItWorksHref}&tab=videos`}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-forest px-6 text-[16px] font-medium text-white hover:bg-forest/90 sm:w-auto"
          >
            Watch now <ArrowRight className="size-5" aria-hidden />
          </Link>
        </div>
        <nav aria-label="Jump to a part of How it works" className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(
            [
              ["videos", "Videos", Play],
              ["flowchart", "Flowchart", Workflow],
              ["pictures", "Picture guide", Images],
              ["questions", "Questions", MessageCircleQuestion],
            ] as [string, string, LucideIcon][]
          ).map(([tab, label, Icon]) => (
            <Link
              key={tab}
              href={`${howItWorksHref}&tab=${tab}`}
              className="flex min-h-12 items-center gap-2.5 rounded-2xl bg-white/80 px-4 py-2.5 text-[15px] font-medium text-forest ring-1 ring-line hover:bg-white hover:ring-sage"
            >
              <Icon className="size-[18px] shrink-0 text-pine" aria-hidden />
              {label}
            </Link>
          ))}
        </nav>
      </section>

      {asked ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-dusk/70 p-4 text-[15px] text-dusk-ink">
          <p>
            <span className="font-semibold">You asked for {rateLabel} a box{discount !== 10 ? ` and ${discount}% off for your customers` : ""}.</span> FUYL reviews it with your application{offered ? `; your offer was ${inr(offered)} a box` : ""}.
          </p>
          {editable ? (
            <button type="button" disabled={pending} onClick={back} className="inline-flex min-h-10 items-center gap-1.5 font-medium hover:underline">
              <RotateCcw className="size-4" aria-hidden /> Back to my offer
            </button>
          ) : null}
        </div>
      ) : null}
      {offerNote ? <p className="rounded-2xl bg-white/70 p-4 text-[15px] ring-1 ring-line">Your note to FUYL: “{offerNote}”</p> : null}

      {/* The headline: what a month could look like, and the rate per box. */}
      <section className="rounded-[28px] bg-forest p-6 text-white sm:p-10" aria-label="Your commission">
        <div className="grid items-center gap-6 md:grid-cols-[1fr_auto]">
          <div className="hidden md:block">
            <p className="text-[20px] text-white/80">Your commission each month</p>
            <p className={cn("mt-1 text-[96px] leading-none font-medium tracking-tight lg:text-[120px]", LIME)} data-testid="monthly">
              {inr(monthly)}
            </p>
            <p className="mt-4 text-[20px]">{inr(monthly * 12)} over 12 months, if they keep reordering</p>
            <p className="mt-2 max-w-xl text-[14px] text-white/70">
              Before tax. {tds.percent}% TDS applies once you pass {inr(tds.threshold)} in a financial year. An example, not a promise. What you earn depends on actual orders.
            </p>
          </div>
          <div className="md:hidden">
            <p className="text-[28px] leading-tight font-semibold">Recommend FUYL Complete+. Earn every time they buy.</p>
          </div>
          <div className="flex items-end gap-4 md:block md:text-right">
            <p className={cn("text-[72px] leading-none font-medium tracking-tight md:text-[96px]", LIME)} data-testid="rate">
              {rateLabel}
            </p>
            <p className="pb-2 text-[16px] text-white/85 md:mt-2 md:pb-0">for you, on every box sold{repeat.kind === "same" ? ", reorders too" : ""}</p>
          </div>
        </div>
        <p className="mt-5 text-[17px] md:hidden">Your customers save {discount}% with your code.</p>
      </section>

      {/* The calculator and one customer's reorders. */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section aria-labelledby="adds-up">
          <h4 id="adds-up" className="mb-3 text-[24px] font-medium">
            See what it adds up to
          </h4>
          <div className="rounded-[24px] bg-white p-5 ring-1 ring-line sm:p-7">
            <div className="grid gap-6 md:grid-cols-2">
              <div>
                <div className="flex items-baseline justify-between gap-3">
                  <label htmlFor="clients" className="text-[17px] font-medium">
                    Customers who buy with your code
                  </label>
                  <span className="text-[30px] font-medium" aria-hidden>
                    {clients}
                  </span>
                </div>
                <input id="clients" type="range" min={1} max={50} value={clients} onChange={(e) => setClients(Number(e.target.value))} className="mt-4 w-full accent-[#13291f]" />
              </div>
              <div>
                <p className="mb-3 text-[17px] font-medium">Boxes each customer buys a month</p>
                <div role="radiogroup" aria-label="Boxes each customer buys a month" className="grid grid-cols-2 gap-3">
                  {(
                    [
                      [1, "1 box", "15 days of sachets"],
                      [2, "2 boxes", "A full month, one sachet a day"],
                    ] as const
                  ).map(([n, title, sub]) => (
                    <button
                      key={n}
                      type="button"
                      role="radio"
                      aria-checked={boxes === n}
                      onClick={() => setBoxes(n)}
                      className={cn("rounded-2xl border px-3 py-3 text-center", boxes === n ? "border-forest bg-mint/70" : "border-line bg-white")}
                    >
                      <span className="block text-[17px] font-semibold">{title}</span>
                      <span className="block text-[14px] text-muted-foreground">{sub}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <p className="mt-6 border-t border-line pt-4 text-[17px] text-muted-foreground" data-testid="sum">
              {clients} customer{clients === 1 ? "" : "s"} × {boxes} box{boxes === 1 ? "" : "es"} × {inr(rate)} = {inr(monthly)} a month
            </p>
            <div className="mt-5 rounded-2xl bg-forest p-5 text-white md:hidden">
              <p className="text-[16px] text-white/80">Your commission each month</p>
              <p className={cn("text-[52px] leading-none font-medium", LIME)}>{inr(monthly)}</p>
              <p className="mt-2 text-[16px]">{inr(monthly * 12)} over 12 months, if they keep reordering</p>
              <p className="mt-2 text-[13px] text-white/70">Before tax. {tds.percent}% TDS applies once you pass {inr(tds.threshold)} in a financial year. An example, not a promise.</p>
            </div>
          </div>
        </section>
        <section aria-labelledby="reorders">
          <h4 id="reorders" className="mb-3 text-[18px] font-semibold">
            One customer who reorders
          </h4>
          <ul className="space-y-2.5">
            {ladder.map(([label, value, tone]) => (
              <li key={label} className={cn("flex items-center justify-between gap-3 rounded-2xl px-5 py-4", tone === "dark" ? "bg-forest-2 text-white" : "bg-[#e3ebcd] text-forest")}>
                <span className="text-[15px]">{label}</span>
                <span className="text-[22px] font-semibold">{value}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* Where customers come from. */}
      <section aria-labelledby="two-ways">
        <h4 id="two-ways" className="mb-3 text-[24px] font-medium">
          Two ways customers reach you
        </h4>
        <div className="grid gap-5 md:grid-cols-2">
          {(
            [
              ["Your own customers", "People you already advise.", ["You share your personal code", `They order on fuyl.in and get ${discount}% off`, `You earn ${inr(rate)} on each box they buy from your code`]],
              [
                "New customers from FUYL",
                consultationsOptIn ? "Website visitors who ask for expert advice. You've said you'll offer these." : "Website visitors who ask for expert advice. Optional.",
                ["FUYL books a visitor into a slot that suits you", "You give a free 20-minute consultation", `They can become your long-term customer, and you earn ${inr(rate)} on each box they buy from your code`],
              ],
            ] as const
          ).map(([title, sub, steps]) => (
            <div key={title} className="rounded-[24px] bg-white p-6 ring-1 ring-line">
              <p className="text-[22px] font-medium">{title}</p>
              <p className="mt-1 text-[16px] text-muted-foreground">{sub}</p>
              <ol className="mt-5 space-y-3">
                {steps.map((s, i) => (
                  <li key={s} className="flex items-start gap-3 text-[16px]">
                    <span className={cn("grid size-8 shrink-0 place-items-center rounded-full text-[14px] font-semibold", i === steps.length - 1 ? "bg-forest text-white" : "bg-mint text-mint-ink")}>{i + 1}</span>
                    <span className={cn("pt-1", i === steps.length - 1 && "font-semibold")}>{s}</span>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      </section>

      {/* When the money arrives. */}
      <section className="rounded-[24px] bg-white p-6 ring-1 ring-line sm:p-8" aria-labelledby="money">
        <h4 id="money" className="text-[24px] font-medium">
          When the money reaches you
        </h4>
        <ol className="mt-6 grid gap-6 md:grid-cols-3">
          {(
            [
              ["Box is delivered", "The order shows in your dashboard.", "bg-sage/40"],
              [`${plan.holdDays} days pass`, "The return window closes. Returned, refunded or cancelled orders don't earn.", "bg-pine"],
              ["FUYL pays you monthly", `Once you reach ${inr(plan.minPayout)}. Anything less carries over to next month.`, "bg-forest"],
            ] as const
          ).map(([title, body, bar]) => (
            <li key={title}>
              <span className={cn("block h-1 rounded-full", bar)} aria-hidden />
              <p className="mt-4 text-[17px] font-semibold">{title}</p>
              <p className="mt-1 text-[15px] text-muted-foreground">{body}</p>
            </li>
          ))}
        </ol>
        <p className="mt-6 text-[14px] text-muted-foreground">
          {tds.percent}% TDS is deducted once your commission passes {inr(tds.threshold)} in a financial year, as Indian tax rules require. FUYL reviews your rate after three months, comparing it with your actual orders.
        </p>
      </section>

      {editable ? (
        <>
          <section className="hidden flex-wrap items-center justify-between gap-4 rounded-[24px] bg-mint/80 p-6 sm:flex sm:p-8" aria-label="Your decision">
            <div>
              <p className="text-[22px] font-medium">Happy with these terms?</p>
              <p className="text-[16px] text-muted-foreground">
                You can suggest changes before you agree to anything.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Button variant="outline" size="xl" className="h-14 rounded-full px-7 text-[17px]" onClick={onSuggest}>
                Suggest changes
              </Button>
              <Button size="xl" className="h-14 rounded-full px-7 text-[17px]" onClick={onAccept}>
                Accept these terms
              </Button>
            </div>
          </section>
          {/* On a phone the two choices stay pinned to the bottom of the screen while the offer is in view, then scroll away with it. */}
          <div className="sticky bottom-0 z-30 -mx-4 grid grid-cols-2 gap-3 border-t border-line bg-white/95 p-4 backdrop-blur sm:hidden" data-testid="offer-bar">
            <Button variant="outline" size="xl" className="h-14 rounded-full text-[17px]" onClick={onSuggest}>
              Suggest changes
            </Button>
            <Button size="xl" className="h-14 rounded-full text-[17px]" onClick={onAccept}>
              Accept terms
            </Button>
          </div>
        </>
      ) : null}
    </div>
  );
}

/* -------------------------------- Suggest changes -------------------------------- */

export function SuggestForm({
  plan,
  standardDiscount,
  consultationsOptIn,
  offerNote,
  onDone,
  onCancel,
}: {
  plan: CommissionPlan;
  standardDiscount: number;
  consultationsOptIn: boolean;
  offerNote?: string;
  onDone: () => void;
  onCancel: () => void;
}) {
  const complete = planProducts(plan).find((p) => p.product === "complete");
  const offered = plan.offer?.rate ?? complete?.own ?? 0;
  const [feeType, setFeeType] = useState<"flat" | "percent">(complete?.feeType ?? "flat");
  const [rate, setRate] = useState<number | "">(complete?.own ?? offered);
  const [discount, setDiscount] = useState<number | "">(plan.customerDiscountPercent);
  const [optIn, setOptIn] = useState(consultationsOptIn);
  const [note, setNote] = useState(offerNote ?? "");
  const [pending, start] = useSafeTransition();

  const rateText = (f: "flat" | "percent", r: number | "") => (f === "flat" ? `${inr(r === "" ? 0 : r)} a box` : `${r === "" ? 0 : r}% a box`);
  const changes = [
    feeType !== "flat" || rate !== offered ? `${inr(offered)} a box → ${rateText(feeType, rate)}` : null,
    discount !== standardDiscount ? `${standardDiscount}% → ${discount === "" ? 0 : discount}% off for your customers` : null,
    optIn !== consultationsOptIn ? (optIn ? "You'll offer free consultations" : "No free consultations for now") : null,
    note.trim() ? "A note for FUYL" : null,
  ].filter(Boolean) as string[];
  const problem =
    rate === "" ? "Enter what you'd like to earn per box." : feeType === "flat" && rate > 10000 ? "A fixed amount can be at most ₹10,000 a box." : feeType === "percent" && rate > 50 ? "A share can be at most 50%." : discount === "" || discount > 50 ? "Enter a discount from 0% to 50%." : null;

  const send = () =>
    start(async () => {
      const fd = new FormData();
      fd.set("feeType", feeType);
      fd.set("rate", String(rate));
      fd.set("discount", String(discount));
      fd.set("consultations", optIn ? "yes" : "no");
      fd.set("note", note);
      const r = await suggestChanges(fd);
      if (!r.ok) return void toast.error(r.error);
      toast.success(r.message ?? "Sent to FUYL");
      onDone();
    });
  const reset = () => {
    setFeeType("flat");
    setRate(offered);
    setDiscount(standardDiscount);
    setNote("");
  };

  const row = "flex flex-col gap-4 border-b border-line py-6 first:pt-0 sm:flex-row sm:items-center sm:justify-between";
  return (
    <div className="space-y-6 pb-4">
      <div>
        <h3 className="text-[34px] leading-tight font-medium tracking-tight sm:text-[44px]">Suggest changes</h3>
        <p className="mt-2 max-w-2xl text-[17px] text-muted-foreground">Edit only what you&apos;d like to be different. FUYL reviews it and talks it through with you. Nothing is final until you both agree.</p>
      </div>
      <div className="rounded-[24px] bg-white p-5 ring-1 ring-line sm:p-8">
        <div className={row}>
          <div>
            <p className="text-[18px] font-semibold">What you earn per box</p>
            <p className="text-[15px] text-muted-foreground">Your offer: {inr(offered)}. A share is a % of the box price before your customer&apos;s discount.</p>
          </div>
          <div className="flex items-center gap-3">
            <div role="radiogroup" aria-label="Fixed amount or share" className="flex overflow-hidden rounded-2xl border border-line">
              {(["flat", "percent"] as const).map((f) => (
                <button key={f} type="button" role="radio" aria-checked={feeType === f} onClick={() => setFeeType(f)} className={cn("h-14 w-14 text-[18px] font-semibold", feeType === f ? "bg-forest text-white" : "bg-white")}>
                  {f === "flat" ? "₹" : "%"}
                </button>
              ))}
            </div>
            <input aria-label={feeType === "flat" ? "Rupees per box" : "Percent of the box price"} id="suggest-rate" type="number" inputMode="decimal" min={0} value={rate} onChange={(e) => setRate(e.target.value === "" ? "" : Number(e.target.value))} className="h-14 w-36 rounded-2xl border border-line px-4 text-[20px] outline-none focus:border-forest/60" />
          </div>
        </div>
        <div className={row}>
          <div>
            <p className="text-[18px] font-semibold">Your customers&apos; discount (%)</p>
            <p className="text-[15px] text-muted-foreground">FUYL&apos;s standard: {standardDiscount}%</p>
          </div>
          <input aria-label="Customer discount in percent" id="suggest-discount" type="number" inputMode="decimal" min={0} max={50} value={discount} onChange={(e) => setDiscount(e.target.value === "" ? "" : Number(e.target.value))} className="h-14 w-36 rounded-2xl border border-line px-4 text-[20px] outline-none focus:border-forest/60" />
        </div>
        <div className={row}>
          <div>
            <p className="text-[18px] font-semibold">Free 20-minute consultations</p>
            <p className="text-[15px] text-muted-foreground">For visitors who ask FUYL for advice</p>
          </div>
          <div role="radiogroup" aria-label="Free consultations" className="flex gap-3">
            {(
              [
                [true, "I'll offer them"],
                [false, "Not now"],
              ] as const
            ).map(([v, label]) => (
              <button key={label} type="button" role="radio" aria-checked={optIn === v} onClick={() => setOptIn(v)} className={cn("h-14 rounded-2xl border px-5 text-[17px] font-semibold", optIn === v ? "border-forest bg-forest text-white" : "border-line bg-white")}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="pt-6">
          <label htmlFor="suggest-note" className="text-[18px] font-semibold">
            Anything else you&apos;d like to change?
          </label>
          <textarea id="suggest-note" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} placeholder="For example, a different payout date" rows={4} className="mt-3 w-full rounded-2xl border border-line p-4 text-[16px] outline-none focus:border-forest/60" />
        </div>
        {problem ? (
          <p role="alert" className="mt-2 text-[15px] font-medium text-ember-ink">
            {problem}
          </p>
        ) : null}
      </div>
      <div className="flex flex-col gap-4 rounded-[24px] bg-mint/80 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-7">
        <div>
          <p className="text-[20px] font-medium">What you&apos;re asking for</p>
          <p className="text-[16px] text-muted-foreground" data-testid="asking">
            {changes.length ? `${changes.join(". ")}. Everything else stays as offered.` : "Nothing yet: everything is as offered."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <button type="button" onClick={onCancel} className="text-[16px] font-medium text-muted-foreground hover:underline">
            Cancel
          </button>
          <button type="button" onClick={reset} className="text-[16px] font-medium underline underline-offset-4">
            Back to my offer
          </button>
          <Button size="xl" className="h-14 rounded-full px-7 text-[17px]" disabled={pending || Boolean(problem)} onClick={send}>
            {pending ? "Sending…" : "Send to FUYL"}
          </Button>
        </div>
      </div>
    </div>
  );
}
