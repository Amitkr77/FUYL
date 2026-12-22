"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAction } from "@/components/use-action";
import { planProducts } from "@/lib/commission";
import type { CommissionPlan, ProductTerms, Profession } from "@/lib/domain/types";
import { PRODUCTS, type ProductId } from "@/lib/products";
import { PROFESSION_LABEL } from "@/lib/format";
import { applyPlanToCategories, savePlan } from "@/server/admin-actions";
import { ActButton } from "./ui";

const field = "h-11 w-full rounded-xl border border-line bg-white/70 px-3 text-[15px]";

function Num({ name, label, value, suffix, step = "1" }: { name: string; label: string; value: number; suffix?: string; step?: string }) {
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

const BLANK: Omit<CommissionPlan, "id" | "version"> = {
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
function ProductBlock({ id, name, initial }: { id: ProductId; name: string; initial?: ProductTerms }) {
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
        <p className="text-sm text-muted-foreground">Not included: this product earns no commission on this plan.</p>
      )}
    </fieldset>
  );
}

export function PlanForm({ plan, customFor, label }: { plan?: CommissionPlan; customFor?: { id: string; name: string }; label?: string }) {
  const [open, setOpen] = useState(false);
  const p = plan ?? BLANK;
  const blocks = planProducts(p);
  const custom = customFor ?? (plan?.customFor ? { id: plan.customFor, name: "" } : undefined);
  const { pending, run } = useAction();
  return (
    <>
      <Button type="button" size="sm" variant={plan ? "outline" : "default"} onClick={() => setOpen(true)}>
        {label ?? (plan ? "Edit" : "New plan")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{plan ? `Edit ${plan.name}` : "New commission plan"}</DialogTitle>
            <DialogDescription>
              {plan ? `Saving makes version ${plan.version + 1}. New orders use it; orders already placed keep the commission worked out when they came in.` : "Experts get a plan at approval."}
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              run(() => savePlan(fd), () => setOpen(false));
            }}
          >
            {plan ? <input type="hidden" name="id" value={plan.id} /> : null}
            {custom ? <input type="hidden" name="customFor" value={custom.id} /> : null}
            <label className="block text-[14px]">
              <span className="mb-1 block text-muted-foreground">Name</span>
              <input name="name" defaultValue={p.name} className={field} required minLength={3} maxLength={80} />
            </label>
            {custom ? (
              <p className="rounded-xl bg-dusk p-3 text-[14px] text-dusk-ink">This plan is for one expert only. Changing it doesn&apos;t affect anyone else.</p>
            ) : (
              <fieldset>
                <legend className="mb-1 text-[14px] text-muted-foreground">Default plan for (one plan per profession; new experts start from it)</legend>
                <div className="flex flex-wrap gap-3">
                  {(Object.keys(PROFESSION_LABEL) as Profession[]).map((k) => (
                    <label key={k} className="flex items-center gap-2 text-[15px]">
                      <input type="checkbox" name="categories" value={k} defaultChecked={p.categories.includes(k)} />
                      {PROFESSION_LABEL[k]}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            <label className="block text-[14px]">
              <span className="mb-1 block text-muted-foreground">Note shown instead of rates (for non-commission terms, such as doctors)</span>
              <input name="note" defaultValue={p.note ?? ""} className={field} maxLength={300} />
            </label>

            <div className="space-y-3">
              <p className="text-[15px] font-semibold">Commercials per product</p>
              {PRODUCTS.map((x) => (
                <ProductBlock key={x.id} id={x.id} name={x.name} initial={blocks.find((b) => b.product === x.id)} />
              ))}
            </div>

            <fieldset className="space-y-3">
              <legend className="mb-2 text-[15px] font-semibold">For all products</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <Num name="customerDiscountPercent" label="Client discount" suffix="%" value={p.customerDiscountPercent} step="0.5" />
                <label className="text-[14px]">
                  <span className="mb-1 block text-muted-foreground">Payout frequency</span>
                  <select name="payoutFrequency" defaultValue="monthly" className={field}>
                    <option value="monthly">Monthly</option>
                  </select>
                </label>
                <label className="text-[14px]">
                  <span className="mb-1 block text-muted-foreground">Buffer after delivery</span>
                  <select name="holdDays" defaultValue={String([7, 10, 15].includes(p.holdDays) ? p.holdDays : 7)} className={field}>
                    <option value="7">7 days</option>
                    <option value="10">10 days</option>
                    <option value="15">15 days</option>
                  </select>
                </label>
                <Num name="minPayout" label="Minimum payout" suffix="₹" value={p.minPayout} />
              </div>
              <p className="text-sm text-muted-foreground">TDS (rate and the ₹ threshold) is set once for everyone in Settings.</p>
            </fieldset>

            <label className="block text-[14px]">
              <span className="mb-1 block text-muted-foreground">
                Plan terms and conditions <span className="text-foreground/60">(shown with the agreement; experts accept them with a code. Changing them asks every expert on this plan to accept again, and holds their payouts until they do.)</span>
              </span>
              <textarea name="terms" defaultValue={p.terms ?? ""} rows={8} maxLength={10000} className="w-full rounded-xl border border-line bg-white/70 px-3 py-2 text-[15px] leading-relaxed" placeholder={"1. Commission is earned only on delivered orders…\n2. …"} />
            </label>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {plan ? "Save new version" : "Create plan"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function ApplyPlan({ id, name }: { id: string; name: string }) {
  return (
    <ActButton action={() => applyPlanToCategories(id)} confirm={`Move every approved expert in ${name}'s professions onto it? Applies to their new orders. Experts with commercials adjusted just for them keep those.`}>
      Apply to its professions
    </ActButton>
  );
}
