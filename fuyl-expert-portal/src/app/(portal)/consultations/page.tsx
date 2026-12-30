import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FeedbackComments, RatingSummaryView } from "@/components/feedback";
import { PageHeader, PageSkeleton, Panel, PanelHeader, Pill, td, th, type Tone } from "@/components/kit";
import { AcceptingToggle, BookingRules, Overrides, WeeklySchedule } from "@/components/portal/availability";
import { OutcomeButton } from "@/components/portal/outcome";
import type { ConsultationRequest } from "@/lib/domain/types";
import { CONSULT_LABEL, GOAL_LABEL, inr, time12, weekdayDay, weekdayLong } from "@/lib/format";
import { istDate } from "@/lib/time";
import { cn } from "@/lib/utils";
import { getConsultations } from "@/server/queries";

/** For the expert, a reassigned request is simply waiting for FUYL, and a rescheduled one for the visitor. */
const consultLabel = (s: ConsultationRequest["status"]) => (s === "reassigned" ? CONSULT_LABEL.requested : s === "rescheduled" ? "New time offered" : CONSULT_LABEL[s]);

export const metadata: Metadata = { title: "Consultations and availability" };

export default function ConsultationsPage({ searchParams }: PageProps<"/consultations">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Consultations searchParams={searchParams} />
    </Suspense>
  );
}

const TONE: Record<ConsultationRequest["status"], Tone> = {
  requested: "pending",
  confirmed: "confirmed",
  rescheduled: "info",
  reassigned: "pending",
  cancelled: "neutral",
  completed: "solid",
  no_show: "danger",
};

function calendarLink(r: ConsultationRequest) {
  const start = new Date(r.slotStart);
  const end = new Date(start.getTime() + 20 * 60_000);
  const f = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const q = new URLSearchParams({
    action: "TEMPLATE",
    text: `FUYL Free Consultation · ${r.visitor.name}`,
    dates: `${f(start)}/${f(end)}`,
    details: r.meetLink ? `Join: ${r.meetLink}` : "FUYL Free Consultation",
  });
  return `https://calendar.google.com/calendar/render?${q}`;
}

function when(r: ConsultationRequest, now: Date) {
  const sameDay = istDate(r.slotStart) === istDate(now);
  return `${sameDay ? "Today" : weekdayDay(r.slotStart)}, ${time12(r.slotStart)}`;
}

async function Consultations({ searchParams }: { searchParams: PageProps<"/consultations">["searchParams"] }) {
  const sp = await searchParams;
  const d = await getConsultations(typeof sp.date === "string" ? sp.date : undefined);
  const { availability: av, now } = d;
  const step = av.rules.slotMinutes + av.rules.bufferMinutes;

  return (
    <>
      <PageHeader
        eyebrow={d.pool.consulting ? "Free Consultations are 20 minutes. Visitors only see slots you open here." : "Your Free Consultation history"}
        title={d.pool.consulting ? "Consultations and availability" : "Consultations"}
        actions={d.pool.consulting ? <AcceptingToggle accepting={av.acceptingConsultations} /> : undefined}
      />

      {d.pool.reason ? (
        <p className={cn("mb-6 rounded-2xl px-5 py-4 text-[16px]", d.pool.consulting ? "bg-ember-wash text-ember-ink" : "glass")}>
          <span className="font-semibold">{d.pool.consulting ? "Visitors can't book you right now. " : ""}</span>
          {d.pool.reason}
          {d.pool.consulting && d.pool.reason.includes("Edit profile") ? (
            <>
              {" "}
              <Link href="/profile/edit" className="font-semibold underline underline-offset-4">
                Edit profile
              </Link>
            </>
          ) : null}
        </p>
      ) : null}

      {d.pool.consulting ? (
      <>
      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <Panel>
          <PanelHeader title="Weekly schedule" aside="Times in IST" />
          <WeeklySchedule week={d.week} />
        </Panel>
        <div className="space-y-6">
          <Panel>
            <PanelHeader title="Booking rules" className="mb-4" />
            <BookingRules rules={av.rules} />
          </Panel>
          <Panel>
            <PanelHeader title="Days off and extra hours" className="mb-4" />
            <Overrides overrides={av.overrides} today={istDate(now)} />
          </Panel>
        </div>
      </div>

      <Panel className="mt-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-[21px] font-semibold tracking-tight">Your slots on {weekdayLong(d.board.dateIso)}</h2>
          <ul className="flex flex-wrap gap-5 text-[15px] text-muted-foreground">
            <li className="flex items-center gap-2"><span className="size-4 rounded border border-forest/30 bg-white/70" />Open</li>
            <li className="flex items-center gap-2"><span className="size-4 rounded bg-ember-soft" />Requested, held</li>
            <li className="flex items-center gap-2"><span className="size-4 rounded bg-forest" />Confirmed</li>
          </ul>
        </div>
        <nav aria-label="Choose a day" className="-mx-1 mb-5 flex gap-2 overflow-x-auto px-1 pb-1">
          {d.boardDates.map((date) => {
            const active = date === d.board.date;
            return (
              <Link
                key={date}
                href={`/consultations?date=${date}`}
                scroll={false}
                aria-current={active ? "date" : undefined}
                className={cn(
                  "shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap",
                  active ? "bg-forest text-white" : "bg-muted text-muted-foreground hover:text-foreground",
                )}
              >
                {weekdayDay(`${date}T12:00:00+05:30`)}
              </Link>
            );
          })}
        </nav>
        {d.board.slots.length === 0 ? (
          <p className="rounded-xl bg-muted p-5 text-muted-foreground">No hours open on this day.</p>
        ) : (
          <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5 xl:grid-cols-10">
            {d.board.slots.map((s) => (
              <li
                key={s.time}
                className={cn(
                  "grid h-14 place-items-center rounded-xl text-[17px] font-semibold tabular",
                  s.state === "open" && "border border-forest/25 bg-white/70",
                  s.state === "held" && "bg-ember-soft text-ember-ink",
                  s.state === "confirmed" && "bg-forest text-white",
                )}
              >
                {s.time}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 text-[15px] text-muted-foreground">
          {av.rules.slotMinutes}-minute calls
          {av.rules.bufferMinutes ? ` with a ${av.rules.bufferMinutes}-minute gap, so a new slot starts every ${step} minutes.` : " back to back."}
        </p>
      </Panel>
      </>
      ) : null}

      {d.feedback.summary.count || d.consultations.some((r) => r.status === "completed") ? (
        <Panel className="mt-6">
          <PanelHeader title="Your rating" aside="From customers after their Free Consultation" />
          <RatingSummaryView summary={d.feedback.summary} empty="No ratings yet. Customers are asked to rate their call after you mark it Completed." />
          {d.feedback.recent.length ? (
            <div className="mt-6">
              <h3 className="mb-3 text-[15px] font-semibold">What customers said</h3>
              <FeedbackComments items={d.feedback.recent} />
            </div>
          ) : null}
        </Panel>
      ) : null}

      <Panel className="mt-6">
        <PanelHeader title="Consultations" />
        {d.consultations.length === 0 ? (
          <p className="text-muted-foreground">No consultations yet. Once you&apos;re approved and open hours, your Free Consultations land here.</p>
        ) : (
          <div className="-mx-4 overflow-x-auto">
            <table className="w-full min-w-[820px]">
              <thead className="border-b border-line">
                <tr>
                  <th className={th}>When</th>
                  <th className={th}>Visitor</th>
                  <th className={th}>Goal</th>
                  <th className={th}>Status</th>
                  <th className={th}>Order</th>
                  <th className={th}>Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {d.consultations.map((r) => {
                  const order = r.convertedOrderId ? d.orders[r.convertedOrderId] : undefined;
                  const started = Date.parse(r.slotStart) <= now.getTime();
                  return (
                    <tr key={r.id}>
                      <td className={cn(td, "whitespace-nowrap")}>{when(r, now)}</td>
                      <td className={td}>
                        {r.visitor.name}
                        {r.assessment ? (
                          <Link href={`/consultations/${encodeURIComponent(r.id)}/report`} className="mt-1 block text-[14px] font-semibold text-pine underline underline-offset-4">
                            Wellness report · {r.assessment.wellness}
                          </Link>
                        ) : null}
                      </td>
                      <td className={td}>
                        {r.visitor.goals.map((g) => GOAL_LABEL[g]).join(", ")}, {r.visitor.language}
                      </td>
                      <td className={td}>
                        <Pill tone={TONE[r.status]}>{consultLabel(r.status)}</Pill>
                      </td>
                      <td className={td}>
                        {r.status !== "completed" ? "—" : order ? <Pill tone="ordered">Ordered</Pill> : "Not yet"}
                      </td>
                      <td className={td}>
                        {r.status === "requested" || r.status === "reassigned" ? (
                          <span className="text-muted-foreground">FUYL will confirm with you</span>
                        ) : r.status === "rescheduled" ? (
                          <span className="text-muted-foreground">
                            {r.proposedSlotStart ? `New time offered: ${when({ ...r, slotStart: r.proposedSlotStart }, now)}. ` : ""}Waiting for the visitor
                          </span>
                        ) : r.status === "confirmed" && !started ? (
                          <a href={calendarLink(r)} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-4 hover:text-pine">
                            Add to calendar
                          </a>
                        ) : r.status === "confirmed" ? (
                          <OutcomeButton id={r.id} name={r.visitor.name} notes={r.notes} mode="log" />
                        ) : r.status === "completed" && order ? (
                          <span className="text-muted-foreground">{inr(order.commission)} earned</span>
                        ) : r.status === "completed" ? (
                          <Link href={`/recommend?lead=${r.id}`} className="font-semibold underline underline-offset-4 hover:text-pine">
                            {r.recommendedAt ? "Recommend again" : "Recommend"}
                          </Link>
                        ) : r.status === "no_show" ? (
                          <OutcomeButton id={r.id} name={r.visitor.name} notes={r.notes} mode="notes" />
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}
