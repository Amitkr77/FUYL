"use client";

import { useState } from "react";
import type { CommissionPlan, ProductTerms } from "@/lib/domain/types";
import type { ProductId } from "@/lib/products";

/**
 * Commercials fields shared by the admin plan editor and the expert's own
 * commercials step. Product fields are named p_<product>_<field>.
 */

export const field = "h-11 w-full rounded-xl border border-line bg-white/70 px-3 text-[15px]";

export function Num({ name, label, value, suffix, step = "1" }: { name: string; label: string; value: number; suffix?: string; step?: string }) {
  return (
    <label className="text-[14px]">
      <span className="mb-1 block text-muted-foreground">
        {label}
        {suffix ? ` (${suffix})` : ""}
      </span>
      <input name={name} type="number" min={0} step={step} defaultValue={value} className={field} required />
    </label>
  );
}

const DEFAULT_TERMS: Record<ProductId, ProductTerms> = {
  complete: { product: "complete", feeType: "percent", own: 10, fuylLead: 8, repeat: { kind: "same" }, codeRequired: false },
  shaker: { product: "shaker", feeType: "flat", own: 20, fuylLead: 15, repeat: { kind: "first_only" }, codeRequired: true },
};

export const BLANK: Omit<CommissionPlan, "id" | "version"> = {
  name: "",
  categories: [],
  products: [DEFAULT_TERMS.complete],
  feeType: "percent",
  flatFee: 0,
  ownPercent: 10,
  fuylLeadPercent: 8,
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
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-[14px]">
              <span className="mb-1 block text-muted-foreground">Fee type</span>
              <select name={f("feeType")} value={feeType} onChange={(e) => setFeeType(e.target.value as ProductTerms["feeType"])} className={field}>
                <option value="percent">% of the order value</option>
                <option value="flat">Flat fee per unit</option>
              </select>
            </label>
            <Num name={f("own")} label="Own clients" suffix={unit} value={t.own} step={feeType === "flat" ? "1" : "0.5"} />
            <Num name={f("fuylLead")} label="FUYL leads" suffix={unit} value={t.fuylLead} step={feeType === "flat" ? "1" : "0.5"} />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-[14px]">
              <span className="mb-1 block text-muted-foreground">Repeat condition</span>
              <select name={f("repeatKind")} value={repeat} onChange={(e) => setRepeat(e.target.value as typeof repeat)} className={field}>
                <option value="same">Every order (no limit)</option>
                <option value="first_only">One time (first order only)</option>
                <option value="none_after">For a set time</option>
              </select>
            </label>
            {repeat === "none_after" ? (
              <Num name={f("months")} label="For how long" suffix="months" value={t.repeat.kind === "none_after" ? t.repeat.months : 6} />
            ) : (
              <input type="hidden" name={f("months")} value={0} />
            )}
            <label className="flex items-center gap-2 self-end pb-2.5 text-[15px] sm:col-span-1">
              <input type="checkbox" name={f("codeRequired")} defaultChecked={t.codeRequired} />
              Discount code required to earn
            </label>
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Not included: this product earns no commission.</p>
      )}
    </fieldset>
  );
}

/** Client discount, payout frequency, buffer and minimum payout: the terms for all products. */
export function SharedTermsFields({ plan }: { plan: Pick<CommissionPlan, "customerDiscountPercent" | "holdDays" | "minPayout"> }) {
  return (
    <fieldset className="space-y-3">
      <legend className="mb-2 text-[15px] font-semibold">For all products</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <Num name="customerDiscountPercent" label="Client discount" suffix="%" value={plan.customerDiscountPercent} step="0.5" />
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
        </label>
        <Num name="minPayout" label="Minimum payout" suffix="₹" value={plan.minPayout} />
      </div>
      <p className="text-sm text-muted-foreground">TDS (rate and the ₹ threshold) is set once for everyone by FUYL.</p>
    </fieldset>
  );
}
