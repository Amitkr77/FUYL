"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { useAction } from "@/components/use-action";
import type { QueueRow } from "@/server/admin-queries";
import { queueAssign, queueCancel, queueConfirm, queueOutcome, queuePropose } from "@/server/admin-actions";
import { ActButton, AskButton } from "./ui";

const select = "h-11 w-full rounded-xl border border-line bg-white/70 px-3 text-[15px]";

function candidateLabel(c: QueueRow["candidates"][number]) {
  const bits = [c.free ? "free" : "busy at this time"];
  if (c.languageMatch) bits.push("speaks the language");
  if (c.goalMatch) bits.push(`${c.goalMatch} goal match${c.goalMatch > 1 ? "es" : ""}`);
  return `${c.name}: ${bits.join(", ")}`;
}

/** "YYYY-MM-DDTHH:mm" in IST for a datetime-local input. */
function istLocal(iso: string) {
  const d = new Date(Date.parse(iso) + 330 * 60_000);
  return d.toISOString().slice(0, 16);
}

function AssignDialog({ row }: { row: QueueRow }) {
  const [open, setOpen] = useState(false);
  const first = row.candidates.find((c) => c.id !== row.expertId && c.free)?.id ?? row.candidates[0]?.id ?? "";
  const [expertId, setExpertId] = useState(first);
  const [force, setForce] = useState(false);
  const { pending, run } = useAction();
  const chosen = row.candidates.find((c) => c.id === expertId);
  return (
    <>
      <Button type="button" size="sm" variant={row.expertId ? "outline" : "default"} onClick={() => setOpen(true)}>
        {row.expertId ? "Reassign" : "Assign"}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{row.expertId ? "Reassign" : "Assign"} {row.visitor.name}</DialogTitle>
            <DialogDescription>Experts free at this time are listed first, then by language and goals.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => queueAssign(row.id, expertId, force), () => setOpen(false));
            }}
          >
            <div className="space-y-2">
              <Label htmlFor={`assign-${row.id}`}>Expert</Label>
              <select id={`assign-${row.id}`} className={select} value={expertId} onChange={(e) => setExpertId(e.target.value)}>
                {row.candidates.map((c) => (
                  <option key={c.id} value={c.id}>
                    {candidateLabel(c)}
                    {c.id === row.expertId ? " (current)" : ""}
                  </option>
                ))}
              </select>
            </div>
            {chosen && !chosen.free ? (
              <label className="flex items-start gap-2 rounded-xl bg-ember-wash p-3 text-[14px] text-ember-ink">
                <input type="checkbox" className="mt-1" checked={force} onChange={(e) => setForce(e.target.checked)} />
                {chosen.name} isn&apos;t free at this time. Assign anyway (they agreed by phone).
              </label>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending || !expertId || (chosen && !chosen.free && !force)}>
                Assign
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

function ProposeDialog({ row }: { row: QueueRow }) {
  const [open, setOpen] = useState(false);
  const [when, setWhen] = useState(istLocal(row.slotStart));
  const [expertId, setExpertId] = useState(row.expertId ?? row.candidates[0]?.id ?? "");
  const { pending, run } = useAction();
  return (
    <>
      <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>
        Offer new time
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Offer {row.visitor.name} a new time</DialogTitle>
            <DialogDescription>They get a WhatsApp and email with a link to accept or decline. Accepting confirms the call.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => queuePropose(row.id, when, expertId || undefined), () => setOpen(false));
            }}
          >
            <div className="space-y-2">
              <Label htmlFor={`when-${row.id}`}>New time (India time)</Label>
              <input id={`when-${row.id}`} type="datetime-local" step={600} className={select} value={when} onChange={(e) => setWhen(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`pexp-${row.id}`}>Expert</Label>
              <select id={`pexp-${row.id}`} className={select} value={expertId} onChange={(e) => setExpertId(e.target.value)}>
                {row.candidates.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.id === row.expertId ? " (current)" : ""}
                  </option>
                ))}
              </select>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending || !when || !expertId}>
                Send offer
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function QueueActions({ row, calendar, view, past }: { row: QueueRow; calendar: boolean; view: "open" | "upcoming" | "closed"; past: boolean }) {
  if (view === "closed") {
    if (row.status === "no_show")
      return (
        <ActButton action={() => queueOutcome(row.id, "completed")} confirm={`Mark ${row.visitor.name}'s call as completed? They'll get the thank-you message and the expert's code.`}>
          Mark completed
        </ActButton>
      );
    return null;
  }
  if (view === "upcoming") {
    return (
      <div className="flex flex-wrap gap-2">
        {past ? (
          <>
            <ActButton variant="default" action={() => queueOutcome(row.id, "completed")}>
              Completed
            </ActButton>
            <ActButton action={() => queueOutcome(row.id, "no_show")}>No-show</ActButton>
          </>
        ) : (
          <>
            <ProposeDialog row={row} />
            <AssignDialog row={row} />
          </>
        )}
        <AskButton label="Cancel" title={`Cancel ${row.visitor.name}'s call`} field="Reason (sent to the visitor)" multiline submitLabel="Cancel call" onSubmit={(v) => queueCancel(row.id, v)} />
      </div>
    );
  }
  // An open request whose time has gone by can't be confirmed or reassigned: offer a new time or cancel.
  if (past && row.status !== "rescheduled") {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[14px] text-dusk-ink">This time has passed. Offer a new one or cancel.</span>
        <ProposeDialog row={row} />
        <AskButton label="Cancel" title={`Cancel ${row.visitor.name}'s request`} field="Reason (sent to the visitor)" multiline submitLabel="Cancel request" onSubmit={(v) => queueCancel(row.id, v)} />
      </div>
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      {/* While a new time waits on the visitor, the expert can't change; offer a different time instead. */}
      {row.status === "rescheduled" ? <span className="self-center text-[14px] text-muted-foreground">Waiting for the visitor to accept the new time</span> : <AssignDialog row={row} />}
      {row.expertId && row.status !== "rescheduled" ? (
        calendar ? (
          <ActButton variant="default" action={() => queueConfirm(row.id, "")}>
            Confirm + create Meet
          </ActButton>
        ) : (
          <AskButton
            label="Confirm"
            variant="default"
            title={`Confirm ${row.visitor.name}'s call`}
            description="Google Calendar isn't connected, so paste the meeting link. Phone calls can leave it empty."
            field="Meeting link"
            placeholder="https://meet.google.com/abc-defg-hij"
            optional={row.mode === "phone"}
            submitLabel="Confirm"
            onSubmit={(v) => queueConfirm(row.id, v)}
          />
        )
      ) : null}
      <ProposeDialog row={row} />
      <AskButton label="Cancel" title={`Cancel ${row.visitor.name}'s request`} field="Reason (sent to the visitor)" multiline submitLabel="Cancel request" onSubmit={(v) => queueCancel(row.id, v)} />
    </div>
  );
}
