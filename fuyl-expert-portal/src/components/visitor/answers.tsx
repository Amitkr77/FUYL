"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useAction } from "@/components/use-action";
import { answerProposalAction, submitFeedback } from "@/server/visitor-actions";

export function ProposalAnswer({ token }: { token: string }) {
  const [done, setDone] = useState<string | null>(null);
  const { pending, run } = useAction();
  if (done) return <p className="rounded-2xl bg-mint p-5 text-[18px] text-mint-ink">{done}</p>;
  const go = (accept: boolean) => run(() => answerProposalAction(token, accept), (r) => setDone(r.message ?? "Thanks!"));
  return (
    <div className="flex flex-col gap-3 sm:flex-row">
      <Button size="xl" className="h-14 flex-1 rounded-2xl text-[18px]" disabled={pending} onClick={() => go(true)}>
        Yes, this time works
      </Button>
      <Button size="xl" variant="outline" className="h-14 flex-1 rounded-2xl text-[18px]" disabled={pending} onClick={() => window.confirm("Cancel this consultation?") && go(false)}>
        No, cancel
      </Button>
    </div>
  );
}

export function FeedbackForm({ id }: { id: string }) {
  const [rating, setRating] = useState(0);
  const [done, setDone] = useState(false);
  const { pending, run } = useAction();
  if (done) return <p className="rounded-2xl bg-mint p-5 text-[18px] text-mint-ink">Thank you! Your feedback helps us look after every visitor.</p>;
  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        run(() => submitFeedback(id, fd), () => setDone(true));
      }}
    >
      <fieldset>
        <legend className="mb-3 text-[18px] font-semibold">How was your call?</legend>
        <input type="hidden" name="rating" value={rating} />
        <div className="flex gap-2" role="radiogroup" aria-label="Rating out of 5">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={rating === n}
              aria-label={`${n} out of 5`}
              onClick={() => setRating(n)}
              className={`size-14 rounded-2xl border-2 text-[22px] font-semibold ${n <= rating ? "border-forest bg-forest text-white" : "border-line bg-white/70"}`}
            >
              {n}
            </button>
          ))}
        </div>
      </fieldset>
      <label className="block text-[16px]">
        <span className="mb-2 block font-medium">Anything you&apos;d like to tell us? (optional)</span>
        <textarea name="comment" rows={4} maxLength={1000} className="w-full rounded-xl border border-line bg-white/70 px-3 py-2 text-[16px]" />
      </label>
      <Button type="submit" size="xl" className="h-14 w-full rounded-2xl text-[18px]" disabled={pending || !rating}>
        Send
      </Button>
    </form>
  );
}
