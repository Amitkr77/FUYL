"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/components/use-action";
import { logOutcome, saveNotes } from "@/server/actions";

const linkCls = "inline-flex min-h-10 items-center text-[16px] font-semibold underline underline-offset-4 hover:text-pine";

/** "Log outcome" for a call that has happened, or "Notes" to edit private notes. */
export function OutcomeButton({ id, name, notes, mode }: { id: string; name: string; notes?: string; mode: "log" | "notes" }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(notes ?? "");
  const { pending, run } = useAction();
  return (
    <>
      <button type="button" className={linkCls} onClick={() => setOpen(true)}>
        {mode === "log" ? "Log outcome" : "Notes"}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{mode === "log" ? `How did the call with ${name} go?` : `Notes on ${name}`}</DialogTitle>
            <DialogDescription>Notes are private to you. FUYL never sees customer health details without consent.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor={`notes-${id}`}>Private notes</Label>
            <Textarea id={`notes-${id}`} rows={5} value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} />
          </div>
          <DialogFooter className="gap-2">
            {mode === "log" ? (
              <>
                <Button variant="outline" size="xl" disabled={pending} onClick={() => run(() => logOutcome(id, "no_show", text), () => setOpen(false))}>
                  No-show
                </Button>
                <Button size="xl" disabled={pending} onClick={() => run(() => logOutcome(id, "completed", text), () => setOpen(false))}>
                  Completed
                </Button>
              </>
            ) : (
              <Button size="xl" disabled={pending} onClick={() => run(() => saveNotes(id, text), () => setOpen(false))}>
                Save notes
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
