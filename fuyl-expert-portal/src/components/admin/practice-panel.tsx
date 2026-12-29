import { ExternalLink } from "lucide-react";
import { Panel, PanelHeader } from "@/components/kit";
import type { CommissionPlan, Expert } from "@/lib/domain/types";
import { dayMonthLong, inr } from "@/lib/format";
import { DEFAULT_MATRIX, PRACTICE_QUESTIONS } from "@/lib/score";

const SHORT = Object.fromEntries(DEFAULT_MATRIX.questions.map((q) => [q.id, q.short])) as Record<(typeof PRACTICE_QUESTIONS)[number], string>;

/** A link the team can open: a full URL as is, "@handle" as Instagram, anything else as a search. */
function workHref(link: string): string {
  const t = link.trim();
  if (/^https?:\/\//i.test(t)) return t;
  if (/^@[\w.]{2,30}$/.test(t)) return `https://instagram.com/${t.slice(1)}`;
  if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(t)) return `https://${t}`;
  return `https://www.google.com/search?q=${encodeURIComponent(t)}`;
}

/** Admin: what the expert told FUYL about their practice, the score it gave and the offer it made. */
export function PracticePanel({ expert: e, offer, today }: { expert: Expert; offer?: CommissionPlan["offer"]; today: string }) {
  const p = e.practice;
  const due = Boolean(e.reviewDueAt && e.reviewDueAt.slice(0, 10) <= today.slice(0, 10));
  return (
    <Panel>
      <PanelHeader title="About their practice" aside={p ? `Answered ${dayMonthLong(p.answeredAt)}` : undefined} />
      {!p ? (
        <p className="text-[15px] text-muted-foreground">They haven&apos;t answered “About your practice” yet, so they have no offer.</p>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-end gap-6 rounded-xl bg-forest p-4 text-white">
            <div>
              <p className="text-[13px] text-white/75">Score</p>
              <p className="text-[28px] leading-none font-semibold">{p.score}</p>
            </div>
            <div>
              <p className="text-[13px] text-white/75">Offered</p>
              <p className="text-[28px] leading-none font-semibold text-[#dfe8c6]">{inr(offer?.rate ?? p.rate)} a box</p>
            </div>
            <p className="text-[13px] text-white/75">Matrix version {p.matrixVersion}</p>
          </div>
          <dl className="space-y-2 text-[15px]">
            {PRACTICE_QUESTIONS.map((q) => (
              <div key={q} className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 border-b border-line pb-2">
                <dt className="text-muted-foreground">{SHORT[q]}</dt>
                <dd>
                  {p.labels?.[q] ?? `Answer ${p.answers[q] + 1}`} <span className="text-muted-foreground">· {p.breakdown[q]} pt{p.breakdown[q] === 1 ? "" : "s"}</span>
                </dd>
              </div>
            ))}
            <div className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 border-b border-line pb-2">
              <dt className="text-muted-foreground">Their work</dt>
              <dd>
                <a href={workHref(p.workLink)} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 font-medium text-pine underline underline-offset-4">
                  {p.workLink} <ExternalLink className="size-3.5" aria-hidden />
                </a>
              </dd>
            </div>
            <div className="flex flex-wrap justify-between gap-x-4 gap-y-0.5">
              <dt className="text-muted-foreground">Free consultations</dt>
              <dd>{e.consultationsOptIn ? "Will offer them" : "Not now"}</dd>
            </div>
          </dl>
          {e.offerNote ? <p className="mt-4 rounded-xl bg-dusk p-4 text-[15px] text-dusk-ink">Their note: “{e.offerNote}”</p> : null}
        </>
      )}
      {e.reviewDueAt ? (
        <p className={`mt-4 rounded-xl p-4 text-[15px] ${due ? "bg-ember-wash text-ember-ink" : "bg-mint text-mint-ink"}`}>
          {due ? "Rate review due now" : "Rate review due"} {dayMonthLong(e.reviewDueAt)}: compare their rate with their actual orders.
        </p>
      ) : null}
    </Panel>
  );
}
