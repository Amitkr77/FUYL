"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/components/use-action";
import type { SupportStatus } from "@/lib/domain/types";
import { addSupportNote, replySupport, setSupportStatus } from "@/server/support-actions";

/** Reply by email, add an internal note, or move the request along. */
export function SupportActions({ id, status, email, firstName }: { id: string; status: SupportStatus; email: string; firstName: string }) {
  const [reply, setReply] = useState("");
  const [note, setNote] = useState("");
  const [resolve, setResolve] = useState(true);
  const { pending, run } = useAction();

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Label htmlFor="s-reply" className="text-[15px] font-semibold">
          Reply to {firstName} <span className="font-normal text-muted-foreground">(emailed to {email})</span>
        </Label>
        <Textarea id="s-reply" rows={5} value={reply} onChange={(e) => setReply(e.target.value)} className="bg-white/70 text-[15px]" placeholder={`The email starts with “Hi ${firstName},” for you. Write your reply here.`} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-[14px]">
            <input type="checkbox" className="size-4" checked={resolve} onChange={(e) => setResolve(e.target.checked)} />
            Mark resolved after sending
          </label>
          <Button disabled={pending || reply.trim().length < 2} onClick={() => run(() => replySupport(id, reply, resolve), () => setReply(""))}>
            Send reply
          </Button>
        </div>
      </div>

      <div className="space-y-2 border-t border-line pt-5">
        <Label htmlFor="s-note" className="text-[15px] font-semibold">
          Internal note <span className="font-normal text-muted-foreground">(only the FUYL team sees it)</span>
        </Label>
        <Textarea id="s-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} className="bg-white/70 text-[15px]" placeholder="Called the customer, rebooked for Friday 5 pm." />
        <div className="flex flex-wrap justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            {status === "open" ? (
              <Button variant="outline" size="sm" disabled={pending} onClick={() => run(() => setSupportStatus(id, "in_progress"))}>
                Mark in progress
              </Button>
            ) : null}
            {status !== "resolved" ? (
              <Button variant="outline" size="sm" disabled={pending} onClick={() => run(() => setSupportStatus(id, "resolved"))}>
                Mark resolved
              </Button>
            ) : (
              <Button variant="outline" size="sm" disabled={pending} onClick={() => run(() => setSupportStatus(id, "open"))}>
                Reopen
              </Button>
            )}
          </div>
          <Button variant="outline" size="sm" disabled={pending || note.trim().length < 2} onClick={() => run(() => addSupportNote(id, note), () => setNote(""))}>
            Add note
          </Button>
        </div>
      </div>
    </div>
  );
}
