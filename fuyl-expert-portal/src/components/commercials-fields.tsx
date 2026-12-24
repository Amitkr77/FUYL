"use client";

import { useState } from "react";
import type { CommissionPlan, ProductTerms } from "@/lib/domain/types";
import type { ProductId } from "@/lib/products";

/**
 * Commercials fields shared by the admin plan editor and the expert's own
 * commercials step. Product fields are named p_<product>_<field>.
 */

export const field = "h-11 w-full rounded-xl border border-line bg-white/70 px-3 text-[15px]";

/** A one-line plain explanation under a field. */
export const Hint = ({ children }: { children: React.ReactNode }) => <span className="mt-1 block text-[13px] leading-snug text-muted-foreground">{children}</span>;

export function Num({ name, label, value, suffix, step = "1", hint }: { name: string; label: string; value: number; suffix?: string; step?: string; hint?: React.ReactNode }) {
  return (
    <label className="text-[14px]">
      <span className="mb-1 block text-muted-foreground">
        {label}
        {suffix ? ` (${suffix})` : ""}
      </span>
      <input name={name} type="number" min={0} step={step} defaultValue={value} className={field} required />
      {hint ? <Hint>{hint}</Hint> : null}
    </label>
  );
}

const DEFAULT_TERMS: Record<ProductId, ProductTerms> = {
  complete: { product: "complete", feeType: "percent", own: 10, fuylLead: 10, repeat: { kind: "same" }, codeRequired: false },
  shaker: { product: "shaker", feeType: "flat", own: 20, fuylLead: 20, repeat: { kind: "first_only" }, codeRequired: true },
};

export const BLANK: Omit<CommissionPlan, "id" | "version"> = {
  name: "",
  categories: [],
  products: [DEFAULT_TERMS.complete],
  feeType: "percent",
  flatFee: 0,
  ownPercent: 10,
  fuylLeadPercent: 10,
  repeat: { kind: "same" },
  customerDiscountPercent: 10,
  holdDays: 7,
  minPayout: 500,
};

/** One product's commercials. Field names are prefixed p_<product>_. */
export function ProductBlock({ id, name, initial }: { id: ProductId; name: string; initial?: ProductTerms }) {
  const t = initial ?? DEFAULT_TERMS[id];
  const [on, setOn] = useState(Boolean(initial));
  const [feeType, setFeeType] = useState(t.feeType);
  const [repeat, setRepeat] = useState(t.repeat.kind === "reduced" ? "same" : t.repeat.kind);
  const unit = feeType === "flat" ? "₹ per unit" : "%";
  const f = (k: string) => `p_${id}_${k}`;
  return (
    <fieldset className={`rounded-2xl border p-4 ${on ? "border-line bg-white/60" : "border-dashed border-line"}`}>
      <legend className="px-1">
        <label className="flex items-center gap-2 text-[15px] font-semibold">
          <input type="checkbox" name="products" value={id} checked={on} onChange={(e) => setOn(e.target.checked)} />
          {name}
        </label>
      </legend>
      {on ? (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-[14px]">
              <span className="mb-1 block text-muted-foreground">Fee type</span>
              <select name={f("feeType")} value={feeType} onChange={(e) => setFeeType(e.target.value as ProductTerms["feeType"])} className={field}>
                <option value="percent">% of the order value</option>
                <option value="flat">Flat fee per unit</option>
              </select>
              <Hint>A fixed amount for each unit sold, or a share of what the customer pays.</Hint>
            </label>
            <Num name={f("own")} label="Per customer order" suffix={unit} value={t.own} step={feeType === "flat" ? "1" : "0.5"} hint={feeType === "flat" ? "What you earn for each unit a customer buys." : "Your share of the order, after the customer's discount, without GST or shipping."} />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-[14px]">
              <span className="mb-1 block text-muted-foreground">Repeat condition</span>
              <select name={f("repeatKind")} value={repeat} onChange={(e) => setRepeat(e.target.value as typeof repeat)} className={field}>
                <option value="same">Every order (no limit)</option>
                <option value="first_only">One time (first order only)</option>
                <option value="none_after">For a set time</option>
              </select>
              <Hint>Whether you also earn when the same customer orders again.</Hint>
            </label>
            {repeat === "none_after" ? (
              <Num name={f("months")} label="For how long" suffix="months" value={t.repeat.kind === "none_after" ? t.repeat.months : 6} />
            ) : (
              <input type="hidden" name={f("months")} value={0} />
            )}
            <label className="flex items-start gap-2 pt-6 text-[15px] sm:col-span-1">
              <input className="mt-1" type="checkbox" name={f("codeRequired")} defaultChecked={t.codeRequired} />
              <span>
                Discount code required to earn
                <Hint>On: the order counts only if the customer uses your code. Off: your code or your link both count.</Hint>
              </span>
            </label>
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Not included: this product earns no commission.</p>
      )}
    </fieldset>
  );
}

/** Customer discount, payout frequency, buffer and minimum payout: the terms for all products. */
export function SharedTermsFields({ plan }: { plan: Pick<CommissionPlan, "customerDiscountPercent" | "holdDays" | "minPayout"> }) {
  return (
    <fieldset className="space-y-3">
      <legend className="mb-2 text-[15px] font-semibold">For all products</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <Num name="customerDiscountPercent" label="Customer discount" suffix="%" value={plan.customerDiscountPercent} step="0.5" hint="What your customers save when they use your code." />
        <label className="text-[14px]">
          <span className="mb-1 block text-muted-foreground">Payout frequency</span>
          <select name="payoutFrequency" defaultValue="monthly" className={field}>
            <option value="monthly">Monthly</option>
          </select>
        </label>
        <label className="text-[14px]">
          <span className="mb-1 block text-muted-foreground">Buffer after delivery</span>
          <select name="holdDays" defaultValue={String([7, 10, 15].includes(plan.holdDays) ? plan.holdDays : 7)} className={field}>
            <option value="7">7 days</option>
            <option value="10">10 days</option>
            <option value="15">15 days</option>
          </select>
          <Hint>How long after delivery before the commission is final, in case the customer returns the order.</Hint>
        </label>
        <Num name="minPayout" label="Minimum payout" suffix="₹" value={plan.minPayout} hint="FUYL pays once you've earned at least this much. Less carries over to next month." />
      </div>
      <p className="text-sm text-muted-foreground">TDS (rate and the ₹ threshold) is set once for everyone by FUYL.</p>
    </fieldset>
  );
}
