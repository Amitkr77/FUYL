import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ParamSelect } from "@/components/admin/expert-select";
import { ParamTabs } from "@/components/admin/filters";
import { RatingSummaryView, Stars, TagChips } from "@/components/feedback";
import { PageHeader, PageSkeleton, Panel, PanelHeader, td, th } from "@/components/kit";
import { buttonVariants } from "@/components/ui/button";
import { RATING_LABEL } from "@/lib/feedback";
import { dayMonth } from "@/lib/format";
import { maskPhone } from "@/lib/phone";
import { requireAdmin } from "@/server/admin-session";
import { listFeedback, type RatingFilter } from "@/server/feedback";

export const metadata: Metadata = { title: "Feedback" };

const RATINGS: { value: RatingFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "low", label: "1–2 stars" },
  { value: "3", label: "3 stars" },
  { value: "high", label: "4–5 stars" },
];

export default function FeedbackPage(props: PageProps<"/admin/feedback">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: { searchParams: PageProps<"/admin/feedback">["searchParams"] }) {
  await requireAdmin();
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const rating = (RATINGS.find((r) => r.value === one(sp.rating))?.value ?? "all") as RatingFilter;
  const expertId = one(sp.expert) || undefined;
  const { rows, summary, experts } = await listFeedback({ expertId, rating });
  const csv = `/api/admin/feedback?${new URLSearchParams({ rating, ...(expertId ? { expert: expertId } : {}) })}`;
  return (
    <>
      <PageHeader
        title="Feedback"
        eyebrow="What customers said after their Free Consultation. Ratings of 1 or 2 are emailed to the team as they come in."
        actions={
          rows.length ? (
            <a href={csv} className={buttonVariants({ variant: "outline" })}>
              Download CSV
            </a>
          ) : null
        }
      />
      <Panel className="mb-6">
        <PanelHeader title={expertId ? `Rating for ${experts.find((e) => e.id === expertId)?.name ?? "this expert"}` : "Overall rating"} />
        <RatingSummaryView summary={summary} empty="No customer has rated a consultation yet." />
      </Panel>
      <Panel>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <ParamTabs param="rating" options={RATINGS} fallback="all" />
          {experts.length ? <ParamSelect param="expert" label="Expert" allLabel="All experts" options={experts.map((e) => ({ value: e.id, label: e.name }))} /> : null}
        </div>
        {rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px]">
              <thead>
                <tr>
                  <th className={th}>Rating</th>
                  <th className={th}>What they said</th>
                  <th className={th}>Expert</th>
                  <th className={th}>Customer</th>
                  <th className={th}>Call</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => (
                  <tr key={r.id} className="align-top">
                    <td className={td}>
                      <Stars value={r.rating} />
                      <p className="mt-1 text-[13px] text-muted-foreground">{RATING_LABEL[r.rating]}</p>
                    </td>
                    <td className={`${td} max-w-md space-y-2`}>
                      <TagChips tags={r.tags} />
                      {r.comment ? <p className="text-[15px] whitespace-pre-line">{r.comment}</p> : r.tags.length ? null : <p className="text-[14px] text-muted-foreground">No comment</p>}
                    </td>
                    <td className={td}>
                      {r.expertId ? (
                        <Link href={`/admin/experts/${r.expertId}`} className="font-medium text-pine hover:underline">
                          {r.expertName}
                        </Link>
                      ) : (
                        r.expertName
                      )}
                    </td>
                    <td className={td}>
                      <p>{r.visitorName}</p>
                      <p className="tabular text-[13px] text-muted-foreground">{maskPhone(r.visitorPhone)}</p>
                    </td>
                    <td className={td}>
                      <Link href={`/admin/queue?view=closed&focus=${r.id}`} className="text-pine hover:underline">
                        {dayMonth(r.slotStart)}
                      </Link>
                      <p className="text-[13px] text-muted-foreground">rated {dayMonth(r.at)}</p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-[15px] text-muted-foreground">No feedback matches these filters.</p>
        )}
      </Panel>
    </>
  );
}
