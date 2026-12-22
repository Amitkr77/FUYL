"use client";

import { MessageSquareText } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAction } from "@/components/use-action";
import { EXPERT_QUERY_TOPICS } from "@/lib/support";
import { submitExpertQuery } from "@/server/support-actions";

const field = "w-full rounded-xl border border-line bg-white/80 px-4 text-[16px]";

/** Approved experts' details are locked; this is how they ask FUYL to change something. */
export function RaiseQuery({ topic, variant = "default", label = "Raise a query" }: { topic?: (typeof EXPERT_QUERY_TOPICS)[number]; variant?: "default" | "outline"; label?: string }) {
  const [open, setOpen] = useState(false);
  const [t, setT] = useState<string>(topic ?? EXPERT_QUERY_TOPICS[0]);
  const [message, setMessage] = useState("");
  const { pending, run } = useAction();
  return (
    <>
      <Button type="button" size="lg" variant={variant} className="rounded-xl" onClick={() => setOpen(true)}>
        <MessageSquareText className="size-4" aria-hidden />
        {label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Raise a query with FUYL</DialogTitle>
            <DialogDescription>Your details and commercials are locked since you were approved. Tell us what you&apos;d like changed or asked, and we&apos;ll reply by email.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              run(
                () => submitExpertQuery(t, message),
                () => {
                  setOpen(false);
                  setMessage("");
                },
              );
            }}
          >
            <label className="block text-[15px]">
              <span className="mb-1.5 block font-medium">What is it about?</span>
              <select value={t} onChange={(e) => setT(e.target.value)} className={`${field} h-12`}>
                {EXPERT_QUERY_TOPICS.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label className="block text-[15px]">
              <span className="mb-1.5 block font-medium">Your message</span>
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={5}
                minLength={10}
                maxLength={2000}
                required
                placeholder="For example: I've moved to Bengaluru, please update my city."
                className={`${field} py-3 leading-relaxed`}
              />
            </label>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending || message.trim().length < 10}>
                Send query
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
