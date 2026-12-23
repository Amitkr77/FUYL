"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BLANK, field, ProductBlock, SharedTermsFields } from "@/components/commercials-fields";
import { useAction } from "@/components/use-action";
import { planProducts } from "@/lib/commission";
import type { CommissionPlan, Profession } from "@/lib/domain/types";
import { PRODUCTS } from "@/lib/products";
import { PROFESSION_LABEL } from "@/lib/format";
import { applyPlanToCategories, savePlan } from "@/server/admin-actions";
import { ActButton } from "./ui";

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

            <SharedTermsFields plan={p} />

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
