"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAction } from "@/components/use-action";
import type { CommissionPlan, Profession } from "@/lib/domain/types";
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

const BLANK: Omit<CommissionPlan, "id" | "version"> = {
  name: "",
  categories: [],
  feeType: "percent",
  flatFee: 0,
  ownPercent: 10,
  fuylLeadPercent: 8,
  repeat: { kind: "same" },
  customerDiscountPercent: 10,
  holdDays: 7,
  minPayout: 500,
};

export function PlanForm({ plan }: { plan?: CommissionPlan }) {
  const [open, setOpen] = useState(false);
  const p = plan ?? BLANK;
  const [feeType, setFeeType] = useState(p.feeType);
  const [repeatKind, setRepeatKind] = useState(p.repeat.kind);
  const { pending, run } = useAction();
  const repeatValue = p.repeat.kind === "reduced" ? p.repeat.percent : p.repeat.kind === "none_after" ? p.repeat.months : 0;
  return (
    <>
      <Button type="button" size="sm" variant={plan ? "outline" : "default"} onClick={() => setOpen(true)}>
        {plan ? "Edit" : "New plan"}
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
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              run(() => savePlan(fd), () => setOpen(false));
            }}
          >
            {plan ? <input type="hidden" name="id" value={plan.id} /> : null}
            <label className="block text-[14px]">
              <span className="mb-1 block text-muted-foreground">Name</span>
              <input name="name" defaultValue={p.name} className={field} required minLength={3} maxLength={60} />
            </label>
            <fieldset>
              <legend className="mb-1 text-[14px] text-muted-foreground">Default plan for (one plan per profession)</legend>
              <div className="flex flex-wrap gap-3">
                {(Object.keys(PROFESSION_LABEL) as Profession[]).map((k) => (
                  <label key={k} className="flex items-center gap-2 text-[15px]">
                    <input type="checkbox" name="categories" value={k} defaultChecked={p.categories.includes(k)} />
                    {PROFESSION_LABEL[k]}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="block text-[14px]">
              <span className="mb-1 block text-muted-foreground">Note shown instead of rates (for non-commission terms, such as doctors)</span>
              <input name="note" defaultValue={p.note ?? ""} className={field} maxLength={300} />
            </label>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-[14px]">
                <span className="mb-1 block text-muted-foreground">Fee type</span>
                <select name="feeType" value={feeType} onChange={(e) => setFeeType(e.target.value as typeof feeType)} className={field}>
                  <option value="percent">% of order</option>
                  <option value="flat">Flat per order</option>
                  <option value="flat_plus_percent">Flat + %</option>
                </select>
              </label>
              {feeType !== "percent" ? <Num name="flatFee" label="Flat fee" suffix="₹" value={p.flatFee} /> : <input type="hidden" name="flatFee" value={0} />}
              {feeType !== "flat" ? (
                <>
                  <Num name="ownPercent" label="Own clients" suffix="%" value={p.ownPercent} step="0.5" />
                  <Num name="fuylLeadPercent" label="FUYL leads" suffix="%" value={p.fuylLeadPercent} step="0.5" />
                </>
              ) : (
                <>
                  <input type="hidden" name="ownPercent" value={0} />
                  <input type="hidden" name="fuylLeadPercent" value={0} />
                </>
              )}
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-[14px]">
                <span className="mb-1 block text-muted-foreground">Repeat orders</span>
                <select name="repeatKind" value={repeatKind} onChange={(e) => setRepeatKind(e.target.value as typeof repeatKind)} className={field}>
                  <option value="same">Same rate</option>
                  <option value="reduced">Reduced rate</option>
                  <option value="none_after">Stop after N months</option>
                </select>
              </label>
              {repeatKind === "same" ? (
                <input type="hidden" name="repeatValue" value={0} />
              ) : (
                <Num name="repeatValue" label={repeatKind === "reduced" ? "Repeat rate" : "Months"} suffix={repeatKind === "reduced" ? "%" : undefined} value={repeatValue} step={repeatKind === "reduced" ? "0.5" : "1"} />
              )}
              <Num name="customerDiscountPercent" label="Customer discount" suffix="%" value={p.customerDiscountPercent} step="0.5" />
            </div>
            <label className="block text-[14px]">
              <span className="mb-1 block text-muted-foreground">
                Plan terms and conditions <span className="text-foreground/60">(shown with the agreement; experts accept them with a code. Changing them asks every expert on this plan to accept again, and holds their payouts until they do.)</span>
              </span>
              <textarea name="terms" defaultValue={p.terms ?? ""} rows={8} maxLength={10000} className="w-full rounded-xl border border-line bg-white/70 px-3 py-2 text-[15px] leading-relaxed" placeholder={"1. Commission is earned only on delivered orders…\n2. …"} />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <Num name="holdDays" label="Return window before payout" suffix="days" value={p.holdDays} />
              <Num name="minPayout" label="Minimum payout" suffix="₹" value={p.minPayout} />
            </div>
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
    <ActButton action={() => applyPlanToCategories(id)} confirm={`Move every approved expert in ${name}'s professions onto it? Applies to their new orders.`}>
      Apply to its professions
    </ActButton>
  );
}
