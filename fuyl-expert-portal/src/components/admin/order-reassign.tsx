"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/components/use-action";
import { reassignOrder } from "@/server/admin-actions";

const select = "h-11 w-full rounded-xl border border-line bg-white/70 px-3 text-[15px]";

export function OrderReassign({
  orderId,
  storeOrderId,
  current,
  experts,
}: {
  orderId: string;
  storeOrderId: string;
  current?: string;
  experts: { id: string; name: string; code?: string }[];
}) {
  const [open, setOpen] = useState(false);
  // Nothing is pre-selected, so saving can't credit the wrong expert by accident.
  const [expertId, setExpertId] = useState("");
  const [source, setSource] = useState<"code" | "link" | "fuyl_lead">("code");
  const [reason, setReason] = useState("");
  const { pending, run } = useAction();
  return (
    <>
      <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(true)}>
        {current ? "Change" : "Attribute"}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Attribution for order {storeOrderId}</DialogTitle>
            <DialogDescription>
              Commission is worked out again on the expert&apos;s current plan, as a first or repeat order for them. Only active and paused experts are listed. The change and your reason go in
              the audit log.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => reassignOrder(orderId, expertId, source, reason), () => setOpen(false));
            }}
          >
            <div className="space-y-2">
              <Label htmlFor={`re-e-${orderId}`}>Expert</Label>
              <select id={`re-e-${orderId}`} className={select} value={expertId} onChange={(e) => setExpertId(e.target.value)}>
                <option value="" disabled>
                  Choose…
                </option>
                {current ? <option value="none">No expert (unattributed)</option> : null}
                {experts
                  .filter((x) => x.id !== current)
                  .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                    {x.code ? ` (${x.code})` : ""}
                  </option>
                  ))}
              </select>
            </div>
            {expertId && expertId !== "none" ? (
              <div className="space-y-2">
                <Label htmlFor={`re-s-${orderId}`}>Source</Label>
                <select id={`re-s-${orderId}`} className={select} value={source} onChange={(e) => setSource(e.target.value as typeof source)}>
                  <option value="code">Expert&apos;s code</option>
                  <option value="link">Expert&apos;s link</option>
                  <option value="fuyl_lead">FUYL lead (consultation)</option>
                </select>
              </div>
            ) : null}
            <div className="space-y-2">
              <Label htmlFor={`re-r-${orderId}`}>Reason</Label>
              <Textarea id={`re-r-${orderId}`} value={reason} onChange={(e) => setReason(e.target.value)} rows={2} placeholder="Customer used the code on WhatsApp but it didn't apply at checkout" className="bg-white/70" />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending || !expertId || reason.trim().length < 5}>
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
