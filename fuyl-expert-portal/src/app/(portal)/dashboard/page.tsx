import type { Metadata } from "next";
import { PhotoField } from "@/components/join/photo-field";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton, Pill, Panel, PanelHeader, Stat, td, th, type Tone } from "@/components/kit";
import { CopyButton, ShareLinkButton, WhatsAppShareButton } from "@/components/share";
import { shortLink } from "@/lib/format";
import { buttonVariants } from "@/components/ui/button";
import type { CommissionStatus, ConsultationRequest } from "@/lib/domain/types";
import { CONSULT_LABEL, dayMonth, GOAL_LABEL, greeting, inr, longDate, monthYear, time12 } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getDashboard } from "@/server/queries";

/** For the expert, a reassigned request is simply waiting for FUYL, and a rescheduled one for the visitor. */
const consultLabel = (s: ConsultationRequest["status"]) => (s === "reassigned" ? CONSULT_LABEL.requested : s === "rescheduled" ? "New time offered" : CONSULT_LABEL[s]);

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Dashboard />
    </Suspense>
  );
}

type Data = Awaited<ReturnType<typeof getDashboard>>;

const COMMISSION_TONE: Record<CommissionStatus, Tone> = {
  pending: "pending",
  approved: "approved",
  reversed: "danger",
  paid: "neutral",
};
const COMMISSION_LABEL: Record<CommissionStatus, string> = {
  pending: "Pending",
  approved: "Approved",
  reversed: "Reversed",
  paid: "Paid",
};

async function Dashboard() {
  const data = await getDashboard();
  return (
    <>
      {data.expert.welcomeHeldAt ? (
        <p role="status" className="mb-6 rounded-2xl bg-ember-wash px-5 py-4 text-[16px] text-ember-ink">
          <span className="font-semibold">Your code {data.expert.code} is being set up in the FUYL store.</span> Please wait before sharing it. We&apos;ll message you on WhatsApp as soon as it works.
        </p>
      ) : null}
      {data.hasPayout ? null : (
        <section className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-ember-wash px-5 py-4 text-ember-ink">
          <div>
            <h2 className="text-[18px] font-semibold">Add your payout details to get paid</h2>
            <p className="text-[15px]">Your commission keeps adding up. FUYL pays it once your UPI ID or bank account is added.</p>
          </div>
          <Link href="/profile/edit#payout" className={buttonVariants()}>Add payout details</Link>
        </section>
      )}
      {data.expert.photoAt ? null : (
        <section className="glass mb-6 rounded-2xl px-5 pt-5 pb-1">
          <h2 className="mb-1 text-[18px] font-semibold">Add your profile photo</h2>
          <p className="mb-4 text-[15px] text-muted-foreground">Every FUYL expert now has a profile photo. Add a clear, recent photo of your face so the FUYL team can put a face to your name.</p>
          <PhotoField src="/api/photo" />
        </section>
      )}
      <div className="hidden lg:block">
        <Desktop d={data} />
      </div>
      <div className="lg:hidden">
        <Mobile d={data} />
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */

function consultMeta(r: ConsultationRequest) {
  return [GOAL_LABEL[r.visitor.goals[0] ?? "general_wellness"], r.visitor.language, r.mode].join(" · ");
}

/** Joinable from 10 minutes before the call until 20 minutes after it starts. */
function joinable(r: ConsultationRequest, now: Date) {
  const t = Date.parse(r.slotStart);
  return r.status === "confirmed" && !!r.meetLink && now.getTime() >= t - 10 * 60_000 && now.getTime() <= t + 20 * 60_000;
}

function ConsultAction({ r, now }: { r: ConsultationRequest; now: Date }) {
  if (joinable(r, now)) {
    return (
      <a href={r.meetLink} target="_blank" rel="noopener noreferrer" className={buttonVariants({ size: "xl" })}>
        Join
      </a>
    );
  }
  const tone: Tone = ["requested", "reassigned", "rescheduled"].includes(r.status) ? "pending" : r.status === "no_show" ? "danger" : r.status === "completed" ? "solid" : "confirmed";
  return <Pill tone={tone}>{consultLabel(r.status)}</Pill>;
}

/** The call still to come today (or under way): not finished, missed or cancelled. */
function nextCall(d: Data) {
  return d.consultationsToday.find((r) => Date.parse(r.slotStart) + 20 * 60_000 >= d.now.getTime() && !["completed", "no_show", "cancelled"].includes(r.status));
}

/** "Next payout" figure: an open batch's amount, else the estimate. */
function payoutFigure(w: Data["wallet"]) {
  if (w.inBatch) return { net: w.inBatch.net, note: w.inBatch.status === "approved" ? "Being paid now" : "In this month's batch" };
  if (w.hold) return { net: 0, note: w.hold };
  return { net: w.nextPayout.net, note: w.nextPayout.tds ? `After ${inr(w.nextPayout.tds)} TDS` : "No TDS yet this year" };
}

function NoOrders() {
  return <p className="rounded-xl bg-muted p-5 text-muted-foreground">No orders yet. Share your code or link with customers; their orders show up here.</p>;
}

function orderWhen(iso: string, now: Date) {
  return now.getTime() - Date.parse(iso) < 2 * 86_400_000 ? `${dayMonth(iso)}, ${time12(iso)}` : dayMonth(iso);
}

function Funnel({ f }: { f: Data["funnel"] }) {
  const max = Math.max(f.assigned, 1);
  const bars = [
    { label: "Assigned", n: f.assigned, color: "bg-forest" },
    { label: "Confirmed", n: f.confirmed, color: "bg-forest" },
    { label: "Completed", n: f.completed, color: "bg-pine" },
    { label: "Recommended", n: f.recommended, color: "bg-sage" },
    { label: "Ordered", n: f.ordered, color: "bg-ember", strong: true },
  ];
  return (
    <dl className="space-y-4">
      {bars.map((b) => (
        <div key={b.label} className="grid grid-cols-[110px_1fr_40px] items-center gap-4 sm:grid-cols-[160px_1fr_44px]">
          <dt className={cn("text-[15px] sm:text-[16px]", b.strong ? "font-semibold text-foreground" : "text-muted-foreground")}>{b.label}</dt>
          <div className="h-3 overflow-hidden rounded-full bg-forest/[0.07]" aria-hidden>
            <div className={cn("h-full rounded-full", b.color)} style={{ width: `${(b.n / max) * 100}%` }} />
          </div>
          <dd className="text-right text-[17px] font-semibold tabular">{b.n}</dd>
        </div>
      ))}
    </dl>
  );
}

function Desktop({ d }: { d: Data }) {
  const { expert, plan, now } = d;
  return (
    <>
      <header className="mb-8 flex items-end justify-between gap-6">
        <div>
          <p className="text-[15px] text-muted-foreground">{longDate(now)}</p>
          <h1 className="mt-1 text-[38px] leading-tight font-semibold tracking-tight">
            {greeting(now)}, {expert.displayName.split(" ")[0]}
          </h1>
        </div>
        <div className="flex gap-3">
          <ShareLinkButton code={expert.code} url={d.refUrl} className="h-14 rounded-2xl border border-forest/25 px-7 text-[17px]" />
          <Link href="/recommend" className={cn(buttonVariants({ size: "xl" }), "h-14 rounded-2xl px-7 text-[17px]")}>
            Recommend FUYL Complete+
          </Link>
        </div>
      </header>

      <div className="grid gap-5 xl:grid-cols-4 sm:grid-cols-2">
        <Stat dark label="Today's earnings" value={inr(d.today.earnings)} sub={`${d.today.orders} order${d.today.orders === 1 ? "" : "s"} · approved ${plan.holdDays} days after delivery`} />
        <Stat label={`${monthYear(now).split(" ")[0]} so far`} value={inr(d.month.total)} sub={`${inr(d.month.approved)} approved · ${inr(d.month.pending)} pending`} />
        <Stat label="New consultations today" value={d.leadsToday.total} sub={`${d.leadsToday.confirmed} confirmed · ${d.leadsToday.awaiting} awaiting FUYL`} />
        <Stat label="Lead conversion, 30 days" value={`${d.funnel.conversion}%`} sub={`${d.funnel.ordered} orders from ${d.funnel.completed} consultations`} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.45fr_1fr]">
        <Panel>
          <div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 className="text-[21px] font-semibold tracking-tight">Free Consultation leads · last 30 days</h2>
            <p className="text-sm text-muted-foreground">Leads sent to you by FUYL</p>
          </div>
          <Funnel f={d.funnel} />
          <p className="mt-6 text-[15px] text-muted-foreground">
            {d.funnel.noShow} no-show{d.funnel.noShow === 1 ? "" : "s"} in the last 30 days. Tip: send a recommendation within 24 hours of the call.
          </p>
        </Panel>

        <Panel>
          <PanelHeader title="Today's consultations" aside={<Link href="/consultations" className="inline-flex min-h-10 items-center text-[16px] text-foreground underline underline-offset-4">See all</Link>} />
          {d.consultationsToday.length === 0 ? (
            <p className="rounded-xl bg-muted p-5 text-muted-foreground">No consultations today. New leads appear here as FUYL confirms them.</p>
          ) : (
            <ul className="space-y-4">
              {d.consultationsToday.map((r) => (
                <li
                  key={r.id}
                  className={cn("flex items-center gap-5 rounded-2xl border px-5 py-4", joinable(r, now) ? "border-transparent bg-muted" : "border-line")}
                >
                  <span className="w-20 shrink-0 text-[17px] font-semibold tabular">{time12(r.slotStart)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[17px] font-semibold">{r.visitor.name}</span>
                    <span className="block truncate text-[15px] text-muted-foreground">{consultMeta(r)}</span>
                  </span>
                  <ConsultAction r={r} now={now} />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.8fr_1fr]">
        <Panel>
          <PanelHeader title="Latest orders" aside={<Link href="/earnings" className="text-[16px] text-foreground underline underline-offset-4">All earnings</Link>} />
          {d.latestOrders.length === 0 ? (
            <NoOrders />
          ) : (
          <div className="-mx-4 overflow-x-auto">
            <table className="w-full min-w-[540px] whitespace-nowrap [&_td]:px-3 [&_th]:px-3">
              <thead className="border-b border-line">
                <tr>
                  <th className={th}>Date</th>
                  <th className={th}>Customer</th>
                  <th className={th}>Value</th>
                  <th className={th}>You earn</th>
                  <th className={th}>Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {d.latestOrders.map((o) => (
                  <tr key={o.id}>
                    <td className={cn(td, "whitespace-nowrap")}>{orderWhen(o.placedAt, now)}</td>
                    <td className={td}>
                      {o.customerFirstName}, {o.customerCity}
                    </td>
                    <td className={cn(td, "tabular")}>{inr(o.grossValue ?? o.netValue)}</td>
                    <td className={cn(td, "font-semibold tabular")}>{inr(o.commission)}</td>
                    <td className={td}>
                      <Pill tone={COMMISSION_TONE[o.status]}>{COMMISSION_LABEL[o.status]}</Pill>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          )}
        </Panel>

        <Panel>
          <PanelHeader title="Your code and link" />
          <div className="flex items-center justify-between gap-4 rounded-2xl border-2 border-dashed border-ember bg-ember-wash px-6 py-4">
            <div>
              <p className="text-[15px] text-muted-foreground">Discount code · {plan.customerDiscountPercent}% off for customers</p>
              <p className="mt-1 text-[30px] font-semibold tracking-[0.12em]">{expert.code}</p>
            </div>
            <CopyButton text={expert.code} label="Code" className="h-14 rounded-xl border border-forest/25 px-5 text-[16px]" />
          </div>
          <div className="mt-5 flex items-center justify-between gap-4 rounded-2xl bg-muted px-6 py-4">
            <span className="min-w-0 truncate text-[17px]">{shortLink(d.refUrl)}</span>
            <WhatsAppShareButton code={expert.code} url={d.refUrl} className="h-14 rounded-xl px-5 text-[16px]" />
          </div>
          <p className="mt-5 text-[15px] text-muted-foreground">Please mention you earn a commission when you recommend FUYL.</p>
        </Panel>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */

function Mobile({ d }: { d: Data }) {
  const { expert, plan, now } = d;
  const next = nextCall(d);
  const payout = payoutFigure(d.wallet);
  const mins = next ? Math.round((Date.parse(next.slotStart) - now.getTime()) / 60_000) : 0;
  return (
    <div>
      <div className="flex items-end justify-between gap-3 px-1 pb-5">
        <div>
          <p className="text-[15px] text-muted-foreground">{greeting(now)}</p>
          <p className="text-[28px] font-semibold tracking-[-0.025em]">{expert.fullName}</p>
        </div>
        <Link href="/join/how-it-works" className="min-h-11 shrink-0 content-center text-[15px] font-medium text-pine underline underline-offset-4">
          How it works
        </Link>
      </div>
      <div className="space-y-4">
        <section className="glass-dark rounded-[24px] p-6 text-white">
          <div className="flex items-baseline justify-between">
            <p className="text-[15px] text-white/70">Today&apos;s earnings</p>
            <p className="text-[14px] text-[#f6c9a8]">
              {d.today.orders} order{d.today.orders === 1 ? "" : "s"}
              {d.today.pending ? ` · ${d.today.pending} pending` : ""}
            </p>
          </div>
          <p className="mt-2 text-[44px] font-semibold tracking-[-0.02em] tabular">{inr(d.today.earnings)}</p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-white/10 p-4">
              <p className="text-sm text-white/70">{monthYear(now).split(" ")[0]}</p>
              <p className="text-[22px] font-semibold tabular">{inr(d.month.total)}</p>
            </div>
            <div className="rounded-2xl bg-white/10 p-4">
              <p className="text-sm text-white/70">Next payout</p>
              <p className="text-[22px] font-semibold tabular">{inr(payout.net)}</p>
              <p className="mt-0.5 text-[13px] leading-snug text-white/70">{payout.note}</p>
            </div>
          </div>
        </section>

        <div className="grid grid-cols-2 gap-4">
          <Stat label="New leads today" value={d.leadsToday.total} sub={`${d.leadsToday.confirmed} confirmed`} />
          <Stat label="Conversion, 30 days" value={`${d.funnel.conversion}%`} sub={`${d.funnel.ordered} of ${d.funnel.completed}`} />
        </div>

        <section className="glass rounded-[20px] p-6">
          <div className="flex items-baseline justify-between">
            <h2 className="text-[20px] font-semibold">Next consultation</h2>
            {next && mins > 0 ? <span className="text-muted-foreground">in {mins < 60 ? `${mins} min` : `${Math.round(mins / 60)} h`}</span> : null}
          </div>
          {next ? (
            <>
              <div className="mt-4 flex items-center gap-4">
                <span className="grid size-20 place-items-center rounded-2xl bg-mint text-center leading-tight">
                  <span>
                    <span className="block text-[18px] font-semibold">{time12(next.slotStart).split(" ")[0]}</span>
                    <span className="block text-sm uppercase">{time12(next.slotStart).split(" ")[1]}</span>
                  </span>
                </span>
                <span>
                  <span className="block text-[19px] font-semibold">{next.visitor.name}</span>
                  <span className="block text-muted-foreground">{consultMeta(next)} call</span>
                </span>
              </div>
              {joinable(next, now) ? (
                <a href={next.meetLink} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ size: "xl" }), "mt-5 h-14 w-full rounded-2xl text-[17px]")}>
                  Join video call
                </a>
              ) : (
                <p className="mt-5 flex flex-wrap items-center gap-3">
                  <Pill tone={next.status === "confirmed" ? "confirmed" : "pending"}>{consultLabel(next.status)}</Pill>
                  {next.status === "confirmed" && next.meetLink ? <span className="text-[15px] text-muted-foreground">The Join button appears 10 minutes before the call.</span> : null}
                </p>
              )}
            </>
          ) : (
            <p className="mt-3 text-muted-foreground">Nothing else today.</p>
          )}
        </section>

        <section className="rounded-3xl border-2 border-dashed border-ember bg-ember-wash p-6">
          <p className="text-muted-foreground">Your code · {plan.customerDiscountPercent}% off for customers</p>
          <p className="mt-1 text-[36px] font-semibold tracking-[0.12em]">{expert.code}</p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <WhatsAppShareButton code={expert.code} url={d.refUrl} className="h-12 rounded-xl px-2 text-[15px]">WhatsApp</WhatsAppShareButton>
            <CopyButton text={d.refUrl} label="Link" className="h-12 rounded-xl border border-forest/25">
              Copy link
            </CopyButton>
          </div>
        </section>

        <section className="glass rounded-[20px] p-6">
          <div className="flex items-baseline justify-between">
            <h2 className="text-[20px] font-semibold">Latest orders</h2>
            <Link href="/earnings" className="inline-flex min-h-10 items-center underline underline-offset-4">
              See all
            </Link>
          </div>
          {d.latestOrders.length === 0 ? (
            <div className="mt-3">
              <NoOrders />
            </div>
          ) : null}
          <ul className="mt-3 divide-y divide-line">
            {d.latestOrders.slice(0, 3).map((o) => (
              <li key={o.id} className="flex items-center justify-between py-4">
                <span>
                  <span className="block text-[17px] font-semibold">
                    {o.customerFirstName}, {o.customerCity}
                  </span>
                  <span className="block text-muted-foreground">
                    {orderWhen(o.placedAt, now).split(", ").pop()}
                  </span>
                </span>
                <span className="text-right">
                  <span className="block text-[17px] font-semibold tabular">{inr(o.commission)}</span>
                  <span className={cn("block text-sm font-semibold", o.status === "pending" ? "text-ember-ink" : "text-mint-ink")}>
                    {COMMISSION_LABEL[o.status]}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
