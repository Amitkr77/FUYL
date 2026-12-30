import { Star } from "lucide-react";
import { type RatingSummary, RATING_LABEL, TAG_LABEL } from "@/lib/feedback";
import { dayMonth } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Read-only stars; half stars round to the nearest whole for display. */
export function Stars({ value, className, size = "size-4" }: { value: number; className?: string; size?: string }) {
  const full = Math.round(value);
  return (
    <span className={cn("inline-flex items-center gap-0.5", className)} role="img" aria-label={`${value} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={cn(size, n <= full ? "fill-amber-400 text-amber-400" : "text-line")} strokeWidth={1.5} aria-hidden />
      ))}
    </span>
  );
}

/** Average, count and the 5-to-1 spread. */
export function RatingSummaryView({ summary, empty = "No ratings yet." }: { summary: RatingSummary; empty?: string }) {
  if (!summary.count || summary.average === null) return <p className="text-[15px] text-muted-foreground">{empty}</p>;
  const max = Math.max(...summary.spread);
  return (
    <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
      <div>
        <p className="text-[40px] leading-none font-semibold tabular-nums">{summary.average.toFixed(1)}</p>
        <Stars value={summary.average} size="size-5" className="mt-2" />
        <p className="mt-1 text-[14px] text-muted-foreground">
          from {summary.count} {summary.count === 1 ? "rating" : "ratings"}
        </p>
      </div>
      <div className="min-w-48 flex-1 space-y-1">
        {[5, 4, 3, 2, 1].map((n) => (
          <div key={n} className="flex items-center gap-2 text-[13px]">
            <span className="w-3 tabular-nums text-muted-foreground">{n}</span>
            <Star className="size-3 fill-amber-400 text-amber-400" aria-hidden />
            <span className="h-2 flex-1 overflow-hidden rounded-full bg-line/60">
              <span className="block h-full rounded-full bg-amber-400" style={{ width: max ? `${(summary.spread[n - 1] / max) * 100}%` : 0 }} />
            </span>
            <span className="w-6 text-right tabular-nums text-muted-foreground">{summary.spread[n - 1]}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function TagChips({ tags }: { tags: string[] }) {
  if (!tags.length) return null;
  return (
    <span className="flex flex-wrap gap-1.5">
      {tags.map((t) => (
        <span key={t} className="rounded-full bg-sand px-2.5 py-0.5 text-[13px]">
          {TAG_LABEL[t] ?? t}
        </span>
      ))}
    </span>
  );
}

/** Ratings with their comments and tags, without who left them. */
export function FeedbackComments({ items, empty = "No comments yet." }: { items: { rating: number; comment?: string; tags: string[]; at: string }[]; empty?: string }) {
  if (!items.length) return <p className="text-[15px] text-muted-foreground">{empty}</p>;
  return (
    <ul className="divide-y divide-line">
      {items.map((f, i) => (
        <li key={i} className="space-y-2 py-3 first:pt-0 last:pb-0">
          <div className="flex flex-wrap items-center gap-3">
            <Stars value={f.rating} />
            <span className="text-[14px] font-medium">{RATING_LABEL[f.rating]}</span>
            <span className="text-[13px] text-muted-foreground">{dayMonth(f.at)}</span>
          </div>
          <TagChips tags={f.tags} />
          {f.comment ? <p className="text-[15px] whitespace-pre-line">{f.comment}</p> : null}
        </li>
      ))}
    </ul>
  );
}
