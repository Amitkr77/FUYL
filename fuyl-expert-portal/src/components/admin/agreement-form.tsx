"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAction } from "@/components/use-action";
import { publishAgreement } from "@/server/admin-actions";

const field = "w-full rounded-xl border border-line bg-white/70 px-3 text-[15px]";

/** Publish a new agreement version, prefilled from the latest one. */
export function PublishAgreement({ latest }: { latest?: { id: string; title: string; body: string; clauses: { id: string; label: string }[] } }) {
  const [open, setOpen] = useState(false);
  const { pending, run } = useAction();
  const next = latest ? latest.id.replace(/(\d+)$/, (n) => String(Number(n) + 1)) : "v1";
  return (
    <>
      <Button type="button" onClick={() => setOpen(true)}>
        Publish new version
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Publish a new agreement</DialogTitle>
            <DialogDescription>
              Every active expert is emailed and asked to accept it with an OTP. Their payouts wait until they do. Have legal review the text first.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              if (!window.confirm(`Publish ${fd.get("version")} and ask every expert to accept it?`)) return;
              run(() => publishAgreement(fd), () => setOpen(false));
            }}
          >
            <div className="grid gap-3 sm:grid-cols-[140px_1fr]">
              <label className="text-[14px]">
                <span className="mb-1 block text-muted-foreground">Version</span>
                <input name="version" defaultValue={next} className={`${field} h-11`} required pattern="v\d+(\.\d+)?" />
              </label>
              <label className="text-[14px]">
                <span className="mb-1 block text-muted-foreground">Title</span>
                <input name="title" defaultValue={latest?.title ?? "FUYL Expert Partner Agreement"} className={`${field} h-11`} required />
              </label>
            </div>
            <label className="block text-[14px]">
              <span className="mb-1 block text-muted-foreground">Key clauses the expert ticks, one per line as &quot;id: text&quot;</span>
              <textarea name="clauses" rows={6} defaultValue={latest?.clauses.map((c) => `${c.id}: ${c.label}`).join("\n")} className={`${field} py-2`} required />
            </label>
            <label className="block text-[14px]">
              <span className="mb-1 block text-muted-foreground">Full text</span>
              <textarea name="body" rows={14} defaultValue={latest?.body} className={`${field} py-2 font-mono text-[13px]`} required minLength={200} />
            </label>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                Publish
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
