"use client";

import { Star } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FEEDBACK_TAGS, RATING_LABEL } from "@/lib/feedback";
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
  const [hover, setHover] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [done, setDone] = useState(false);
  const { pending, run } = useAction();
  if (done) return <p className="rounded-2xl bg-mint p-5 text-[18px] text-mint-ink">Thank you! Your feedback helps us look after every customer.</p>;
  const shown = hover || rating;
  // Show the kind words for a good call and the problems for a poor one; both for "OK".
  const choices = FEEDBACK_TAGS.filter((t) => !rating || rating === 3 || (rating > 3 ? t.good : !t.good));
  const toggle = (t: string) => setTags((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]));
  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        for (const t of tags) if (choices.some((c) => c.id === t)) fd.append("tags", t);
        run(() => submitFeedback(id, fd), () => setDone(true));
      }}
    >
      <fieldset>
        <legend className="mb-3 text-[18px] font-semibold">How was your call?</legend>
        <input type="hidden" name="rating" value={rating} />
        <div className="flex items-center gap-1" role="radiogroup" aria-label="Rating out of 5" onMouseLeave={() => setHover(0)}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={rating === n}
              aria-label={`${n} out of 5, ${RATING_LABEL[n]}`}
              onClick={() => setRating(n)}
              onMouseEnter={() => setHover(n)}
              className="grid size-14 place-items-center rounded-2xl focus-visible:outline-2 focus-visible:outline-forest"
            >
              <Star className={`size-10 transition-colors ${n <= shown ? "fill-amber-400 text-amber-400" : "text-line"}`} strokeWidth={1.5} />
            </button>
          ))}
        </div>
        <p className="mt-2 h-7 text-[18px] font-medium text-pine" aria-live="polite">
          {shown ? RATING_LABEL[shown] : "Tap a star"}
        </p>
      </fieldset>
      {rating ? (
        <fieldset>
          <legend className="mb-3 text-[16px] font-medium">{rating > 3 ? "What went well?" : rating < 3 ? "What went wrong?" : "Anything stand out?"} (optional)</legend>
          <div className="flex flex-wrap gap-2">
            {choices.map((t) => {
              const on = tags.includes(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(t.id)}
                  className={`rounded-full border-2 px-4 py-2 text-[16px] ${on ? "border-forest bg-forest text-white" : "border-line bg-white/70"}`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </fieldset>
      ) : null}
      <label className="block text-[16px]">
        <span className="mb-2 block font-medium">Anything you&apos;d like to tell us? (optional)</span>
        <textarea name="comment" rows={4} maxLength={1000} className="w-full rounded-xl border border-line bg-white/70 px-3 py-2 text-[16px]" />
      </label>
      <Button type="submit" size="xl" className="h-14 w-full rounded-2xl text-[18px]" disabled={pending || !rating}>
        Send my feedback
      </Button>
    </form>
  );
}
