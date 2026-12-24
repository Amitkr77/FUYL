"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { field, ProductBlock, SharedTermsFields } from "@/components/commercials-fields";
import { useAction } from "@/components/use-action";
import { planProducts } from "@/lib/commission";
import type { CommissionPlan } from "@/lib/domain/types";
import { PRODUCTS } from "@/lib/products";
import { editExpertCommercials } from "@/server/admin-actions";

/**
 * Change one expert's commercials from their profile. While the application is
 * open, saving sends it back to the expert to check and accept.
 */
export function ExpertCommercialsForm({ expertId, name, plan, open: applicationOpen, submitted }: { expertId: string; name: string; plan: CommissionPlan; open: boolean; submitted: boolean }) {
  const [open, setOpen] = useState(false);
  const blocks = planProducts(plan);
  const { pending, run } = useAction();
  return (
    <>
      <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>
        Edit commercials
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Edit {name || "this expert"}&apos;s commercials</DialogTitle>
            <DialogDescription>
              {applicationOpen
                ? submitted
                  ? "These apply to this expert only. Saving sends the application back to them with your changes listed, so they can check and accept."
                  : "These apply to this expert only. They haven't sent their application yet; they'll see these when they accept."
                : "These apply to this expert only, from their next order. Orders already placed keep their commission."}
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              run(() => editExpertCommercials(expertId, fd), () => setOpen(false));
            }}
          >
            <div className="space-y-3">
              <p className="text-[15px] font-semibold">Commission per product</p>
              {PRODUCTS.map((x) => (
                <ProductBlock key={x.id} id={x.id} name={x.name} initial={blocks.find((b) => b.product === x.id)} />
              ))}
            </div>
            <SharedTermsFields plan={plan} />
            {applicationOpen && submitted ? (
              <label className="block text-[14px]">
                <span className="mb-1 block text-muted-foreground">Note to the expert (optional)</span>
                <textarea name="note" rows={3} maxLength={1000} className={`${field} h-auto py-2.5`} placeholder="We can offer ₹120 per pack on Complete+." />
                <span className="mt-1 block text-[13px] text-muted-foreground">They see the changes you made either way, on WhatsApp, by email and on their signup.</span>
              </label>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {applicationOpen && submitted ? "Save and send to the expert" : "Save"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
