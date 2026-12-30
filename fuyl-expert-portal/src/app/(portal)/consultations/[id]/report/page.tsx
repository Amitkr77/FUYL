import { AlertTriangle, ExternalLink, FileText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader, PageSkeleton, Panel, PanelHeader, Pill, type Tone } from "@/components/kit";
import { time12, weekdayDay } from "@/lib/format";
import type { AssessmentSummary } from "@/server/assessment-share";
import { myBookingReport } from "@/server/assessment-view";

export const metadata: Metadata = { title: "Wellness report", robots: { index: false } };

export default function BookingReportPage(props: PageProps<"/consultations/[id]/report">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <View params={props.params} />
    </Suspense>
  );
}

const date = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

/** The assessment's bands: Strong, Good, Needs attention, Priority. */
const bandTone = (band: string): Tone => (band === "Priority" ? "danger" : band === "Needs attention" ? "pending" : "confirmed");

async function View({ params }: { params: PageProps<"/consultations/[id]/report">["params"] }) {
  const { id } = await params;
  const found = await myBookingReport(id);
  if (!found) notFound();
  const { request: r, report } = found;
  const back = (
    <Link href="/consultations" className="hover:underline">
      ← Consultations
    </Link>
  );

  if (report.state !== "ok") {
    const message =
      report.state === "withdrawn"
        ? `${r.visitor.name} has removed their wellness report, so it's no longer shared.`
        : report.state === "unavailable"
          ? "The wellness report couldn't be loaded just now. Please try again in a minute."
          : `${r.visitor.name} hasn't shared a wellness report for this consultation, or access has ended.`;
    return (
      <>
        <PageHeader eyebrow={back} title="Wellness report" />
        <Panel>
          <p className="text-[17px] text-muted-foreground">{message}</p>
        </Panel>
      </>
    );
  }

  const s = report.summary;
  return (
    <>
      <PageHeader
        eyebrow={back}
        title={`${r.visitor.name}'s wellness report`}
        actions={
          <a
            href={`/consultations/${encodeURIComponent(r.id)}/report/full`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-12 items-center gap-2 rounded-xl bg-forest px-5 text-[16px] font-semibold text-white hover:bg-forest/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
          >
            <FileText className="size-4" aria-hidden />
            Open full report
            <ExternalLink className="size-4 opacity-80" aria-hidden />
          </a>
        }
      />
      <p className="-mt-3 mb-6 text-[15px] text-muted-foreground">
        Free Consultation {weekdayDay(r.slotStart)}, {time12(r.slotStart)}. Assessment taken {date(s.takenAt)}. Shared with you for this consultation only; it closes 14 days after the call.
      </p>

      <Safety s={s} />

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_1.4fr]">
        <Panel>
          <PanelHeader title="Scores" />
          <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
            <p>
              <span className="text-[44px] leading-none font-semibold tabular">{s.wellness}</span>
              <span className="text-[17px] text-muted-foreground"> / 100</span>
            </p>
            <Pill tone={bandTone(s.band)}>{s.band}</Pill>
            {s.bmi ? (
              <p className="text-[15px] text-muted-foreground">
                BMI {s.bmi.value} ({s.bmi.band})
              </p>
            ) : null}
          </div>
          <ul className="mt-6 divide-y divide-line">
            {s.pillars.map((p) => (
              <li key={p.name} className="flex items-center justify-between gap-4 py-2.5 text-[16px]">
                <span>{p.name}</span>
                <span className="flex items-center gap-3">
                  <span className="font-semibold tabular">{p.score}</span>
                  <Pill tone={bandTone(p.band)}>{p.band}</Pill>
                </span>
              </li>
            ))}
          </ul>
          <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 text-[15px]">
            {s.profile.ageBand ? (
              <>
                <dt className="text-muted-foreground">Age</dt>
                <dd>{s.profile.ageBand}</dd>
              </>
            ) : null}
            {s.profile.gender ? (
              <>
                <dt className="text-muted-foreground">Gender</dt>
                <dd>{s.profile.gender}</dd>
              </>
            ) : null}
            {s.profile.diet ? (
              <>
                <dt className="text-muted-foreground">Diet</dt>
                <dd>{s.profile.diet}</dd>
              </>
            ) : null}
            <dt className="text-muted-foreground">Already taking</dt>
            <dd>{s.currentSupplements.length ? s.currentSupplements.join(", ") : "No supplements"}</dd>
          </dl>
          {s.somethingElse ? (
            <div className="mt-5 rounded-xl bg-white/60 p-4 ring-1 ring-line">
              <p className="text-[14px] font-medium text-muted-foreground">In their own words</p>
              <p className="mt-1 text-[16px]">“{s.somethingElse}”</p>
            </div>
          ) : null}
        </Panel>

        <Panel>
          <PanelHeader title="Focus areas" aside="With the habits the report already suggested" />
          {s.focus.length === 0 ? (
            <p className="text-muted-foreground">No focus areas chosen.</p>
          ) : (
            <div className="space-y-6">
              {s.focus.map((area) => (
                <section key={area.name}>
                  <h3 className="text-[17px] font-semibold">{area.name}</h3>
                  <ul className="mt-3 space-y-4">
                    {area.concerns.map((c) => (
                      <li key={c.name} className="rounded-xl bg-white/60 p-4 ring-1 ring-line">
                        <p className="font-medium">{c.name}</p>
                        <p className="mt-1 text-[15px] text-muted-foreground">{c.why}</p>
                        {c.food.length || c.lifestyle.length ? (
                          <ul className="mt-2 list-disc space-y-1 pl-5 text-[15px]">
                            {[...c.food, ...c.lifestyle].map((h) => (
                              <li key={h}>{h}</li>
                            ))}
                          </ul>
                        ) : null}
                        {c.doctorNote ? <p className="mt-2 text-[14px] text-ember-ink">{c.doctorNote}</p> : null}
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}

function Safety({ s }: { s: AssessmentSummary }) {
  const flags = [
    ...(s.safety.pregnancy ? [s.safety.pregnancy === "pregnant" ? "Pregnant" : "Breastfeeding"] : []),
    ...s.safety.conditions,
  ];
  if (!flags.length) {
    return (
      <Panel className="py-4 sm:py-5">
        <p className="text-[16px]">
          <span className="font-semibold">Health flags:</span> <span className="text-muted-foreground">no conditions, regular medicines or pregnancy reported.</span>
        </p>
      </Panel>
    );
  }
  return (
    <section className="rounded-[20px] bg-ember-wash p-5 text-ember-ink sm:p-6" aria-labelledby="safety-h">
      <h2 id="safety-h" className="flex items-center gap-2 text-[18px] font-semibold">
        <AlertTriangle className="size-5" aria-hidden />
        Check before you advise
      </h2>
      <ul className="mt-3 flex flex-wrap gap-2">
        {flags.map((f) => (
          <li key={f} className="rounded-full bg-white/70 px-3.5 py-1.5 text-[15px] font-medium">
            {f}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[15px]">
        {s.safety.pregnancy ? "The report doesn't suggest supplements during pregnancy or breastfeeding. " : ""}
        Ask about doses and timing, and suggest they check with their doctor before starting anything new.
      </p>
    </section>
  );
}
