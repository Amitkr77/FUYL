import type { Metadata } from "next";
import Link from "next/link";
import { Stars } from "@/components/feedback";
import { Suspense } from "react";
import { ParamTabs } from "@/components/admin/filters";
import { QueueActions } from "@/components/admin/queue-actions";
import { PageHeader, PageSkeleton, Panel, Pill, type Tone } from "@/components/kit";
import type { ConsultationStatus } from "@/lib/domain/types";
import { dayMonth, GOAL_LABEL, time12, weekdayLong } from "@/lib/format";
import { getQueue } from "@/server/admin-queries";

export const metadata: Metadata = { title: "Consultation queue" };

const TONE: Record<ConsultationStatus, Tone> = {
  requested: "pending",
  reassigned: "pending",
  rescheduled: "info",
  confirmed: "confirmed",
  completed: "approved",
  no_show: "danger",
  cancelled: "neutral",
};
const LABEL: Record<ConsultationStatus, string> = {
  requested: "New",
  reassigned: "Reassigned",
  rescheduled: "New time offered",
  confirmed: "Confirmed",
  completed: "Completed",
  no_show: "No-show",
  cancelled: "Cancelled",
};

function waited(min: number) {
  if (min < 60) return `${min} min`;
  if (min < 48 * 60) return `${Math.round(min / 60)} h`;
  return `${Math.round(min / 1440)} days`;
}

export default function QueuePage(props: PageProps<"/admin/queue">) {
  return (
    <>
      <PageHeader title="Consultation queue" eyebrow="Assign an expert, confirm with a meeting link, offer a new time or cancel. Every step messages the visitor and expert." />
      <Suspense fallback={<PageSkeleton />}>
        <Queue searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function Queue({ searchParams }: { searchParams: PageProps<"/admin/queue">["searchParams"] }) {
  const sp = await searchParams;
  const view = sp.view === "upcoming" || sp.view === "closed" ? sp.view : "open";
  const { rows, counts, calendar, now } = await getQueue(view);
  const nowMs = Date.parse(now);
  return (
    <>
      <ParamTabs
        param="view"
        fallback="open"
        options={[
          { value: "open", label: "Open", count: counts.open },
          { value: "upcoming", label: "Confirmed", count: counts.upcoming },
          { value: "closed", label: "Closed (14 days)" },
        ]}
      />
      {!calendar && view === "open" ? (
        <p className="mb-4 rounded-xl bg-dusk p-4 text-[15px] text-dusk-ink">Google Calendar isn&apos;t connected, so confirming asks for a meeting link. A super admin can connect a Google account in Settings.</p>
      ) : null}
      {rows.length === 0 ? (
        <Panel>
          <p className="py-6 text-center text-muted-foreground">{view === "open" ? "Nothing waiting. New requests appear here." : "No consultations here."}</p>
        </Panel>
      ) : (
        <div className="space-y-4">
          {rows.map((r) => {
            const past = Date.parse(r.slotStart) < nowMs;
            const holdLeft = r.holdUntil ? Math.round((Date.parse(r.holdUntil) - nowMs) / 60_000) : null;
            return (
              <Panel key={r.id} className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-[18px] font-semibold">
                      {r.visitor.name}
                      <span className="ml-2 text-[15px] font-normal text-muted-foreground">
                        {r.mode === "phone" ? "Phone call" : "Video call"} · {r.visitor.language}
                      </span>
                    </p>
                    <p className="text-[15px]">
                      {weekdayLong(r.slotStart)}, {time12(r.slotStart)}
                      {r.proposedSlotStart ? <span className="text-dusk-ink"> → offered {dayMonth(r.proposedSlotStart)}, {time12(r.proposedSlotStart)}</span> : null}
                    </p>
                    <p className="text-[14px] text-muted-foreground">Goals: {r.visitor.goals.map((g) => GOAL_LABEL[g]).join(", ") || "—"}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1 text-right">
                    <Pill tone={past && r.status === "confirmed" ? "pending" : past && view === "open" && r.status !== "rescheduled" ? "danger" : TONE[r.status]}>{past && r.status === "confirmed" ? "Log outcome" : past && view === "open" && r.status !== "rescheduled" ? "Time passed" : LABEL[r.status]}</Pill>
                    {view === "open" ? (
                      <span className="text-[13px] text-muted-foreground">
                        Waiting {waited(r.waitingMinutes)}
                        {r.holdState === "released" ? " · slot released" : holdLeft !== null && holdLeft > 0 ? ` · held ${waited(holdLeft)} more` : holdLeft !== null ? " · hold expired" : ""}
                      </span>
                    ) : null}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
                  <p className="text-[15px]">
                    {r.expertId ? (
                      <>
                        Expert:{" "}
                        <Link href={`/admin/experts/${r.expertId}`} className="font-semibold text-forest hover:underline">
                          {r.expertName ?? r.expertId}
                        </Link>
                        {r.expertUnavailable ? <span className="ml-2 font-semibold text-rose-ink">is {r.expertUnavailable}; reassign this call</span> : null}
                      </>
                    ) : (
                      <span className="text-ember-ink">
                        {r.removedExpertName ? `${r.removedExpertName}'s profile was deleted; ${["completed", "no_show", "cancelled"].includes(r.status) ? "expert removed" : "assign another expert"}` : "No expert yet"}
                      </span>
                    )}
                    {r.meetLink ? (
                      <>
                        {" · "}
                        <a href={r.meetLink} className="text-forest underline" target="_blank" rel="noreferrer">
                          Meeting link
                        </a>
                      </>
                    ) : null}
                    {r.feedback ? (
                      <>
                        {" · "}
                        <Link href={`/admin/feedback?expert=${r.expertId ?? ""}`} className="inline-flex items-center gap-1.5 align-middle hover:underline" title={r.feedback.comment || undefined}>
                          <Stars value={r.feedback.rating} />
                          <span className="text-[14px]">rated {r.feedback.rating}/5</span>
                        </Link>
                      </>
                    ) : r.status === "completed" ? (
                      <span className="text-[14px] text-muted-foreground"> · not rated yet</span>
                    ) : null}
                    {r.cancelReason ? <span className="text-muted-foreground"> · {r.cancelReason}</span> : null}
                  </p>
                  <QueueActions row={r} calendar={calendar} view={view} past={past} />
                </div>
              </Panel>
            );
          })}
        </div>
      )}
    </>
  );
}
