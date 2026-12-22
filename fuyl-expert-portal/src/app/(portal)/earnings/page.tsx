import Link from "next/link";
import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader, PageSkeleton, Panel, PanelHeader, Stat, td, th } from "@/components/kit";
import { RecommendationsTable } from "@/components/portal/recommendations";
import { EarningsFilters, RecommendForm, ShareCard } from "@/components/portal/earnings-widgets";
import { buttonVariants } from "@/components/ui/button";
import { dayMonth, dayMonthLong, inr, monthYear } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getEarnings, type EarningsSource } from "@/server/queries";
import { PRODUCT_OPTIONS } from "@/lib/products";

export const metadata: Metadata = { title: "Earnings and codes" };

export default function EarningsPage({ searchParams }: PageProps<"/earnings">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Earnings searchParams={searchParams} />
    </Suspense>
  );
}

const dash = (n: number) => (n ? inr(n) : "—");

async function Earnings({ searchParams }: { searchParams: PageProps<"/earnings">["searchParams"] }) {
  const sp = await searchParams;
  const source = (["all", "own", "fuyl"].includes(String(sp.source)) ? sp.source : "all") as EarningsSource;
  const d = await getEarnings(typeof sp.period === "string" ? sp.period : undefined, source);
  const { expert, plan } = d;
  const monthLabel = (m: string) => monthYear(`${m}-15T12:00:00+05:30`);

  return (
    <>
      <PageHeader
        eyebrow={`Commission plan: ${plan.name} · ${plan.ownPercent}% on your clients, ${plan.fuylLeadPercent}% on FUYL leads`}
        title="Earnings and codes"
        actions={<EarningsFilters month={d.month} source={source} months={d.months.map((m) => ({ value: m, label: monthLabel(m) }))} />}
      />

      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Pending"
          value={inr(d.summary.pending)}
          sub={<span className="text-muted-foreground">{d.summary.pendingCount} orders not yet delivered, or in the {plan.holdDays}-day return window</span>}
        />
        <Stat
          label="Approved, not yet paid"
          value={inr(d.wallet.approved)}
          sub={
            <span className="text-muted-foreground">
              {d.wallet.approvedCount} orders{d.wallet.clawback ? ` · ${inr(d.wallet.clawback)} returns taken off` : ""}
            </span>
          }
        />
        <Stat label="Reversed" value={inr(d.summary.reversed)} sub={<span className="text-muted-foreground">{d.summary.reversedCount} {d.summary.reversedCount === 1 ? "return" : "returns"}</span>} />
        {d.wallet.inBatch ? (
          <Stat
            dark
            label={d.wallet.inBatch.status === "approved" ? "Being paid now" : "In this month's payout batch"}
            value={inr(d.wallet.inBatch.net)}
            sub={`${d.wallet.inBatch.status === "approved" ? "FUYL is sending this" : "FUYL is preparing this batch"}${expert.payoutLabel ? ` · to ${expert.payoutLabel}` : ""}`}
          />
        ) : (
          <Stat
            dark
            label={`Next payout · ${dayMonthLong(`${d.wallet.nextPayoutOn}T12:00:00+05:30`)}`}
            value={inr(d.wallet.nextPayout.net)}
            sub={
              d.wallet.hold ??
              `${d.wallet.nextPayout.tds ? `After ${inr(d.wallet.nextPayout.tds)} TDS` : "No TDS yet this year"}${expert.payoutLabel ? ` · to ${expert.payoutLabel}` : ""}`
            }
          />
        )}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 *:min-w-0 xl:grid-cols-[1.5fr_1fr]">
        <Panel>
          <PanelHeader
            title="Day by day"
            aside={
              <a
                href={`/api/earnings.csv?period=${d.month}&source=${source}`}
                className={cn(buttonVariants({ variant: "outline", size: "xl" }), "h-12 rounded-xl border border-forest/25 text-foreground")}
              >
                Download CSV
              </a>
            }
          />
          {d.dayRows.length === 0 ? (
            <p className="rounded-xl bg-muted p-5 text-muted-foreground">No orders for {monthLabel(d.month)} with this filter yet.</p>
          ) : (
            <div className="-mx-4 overflow-x-auto">
              <table className="w-full min-w-[600px]">
                <thead className="border-b border-line">
                  <tr>
                    <th className={th}>Date</th>
                    <th className={th}>Orders</th>
                    <th className={th}>Order value</th>
                    <th className={th}>Pending</th>
                    <th className={th}>Approved</th>
                    <th className={th}>Reversed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line tabular">
                  {d.dayRows.map((r) => (
                    <tr key={r.date}>
                      <td className={cn(td, "py-3.5 text-muted-foreground")}>{dayMonth(`${r.date}T12:00:00+05:30`)}</td>
                      <td className={cn(td, "py-3.5")}>{r.orders}</td>
                      <td className={cn(td, "py-3.5")}>{inr(r.value)}</td>
                      <td className={cn(td, "py-3.5")}>{dash(r.pending)}</td>
                      <td className={cn(td, "py-3.5")}>{dash(r.approved)}</td>
                      <td className={cn(td, "py-3.5")}>{dash(r.reversed)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-y border-line font-semibold tabular">
                  <tr>
                    <td className={td}>{monthLabel(d.month).split(" ")[0]}</td>
                    <td className={td}>{d.total.orders}</td>
                    <td className={td}>{inr(d.total.value)}</td>
                    <td className={td}>{inr(d.total.pending)}</td>
                    <td className={td}>{inr(d.total.approved)}</td>
                    <td className={td}>{inr(d.total.reversed)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
          <p className="mt-5 text-[15px] text-muted-foreground">
            Commission becomes Approved {plan.holdDays} days after delivery. Returns, refunds and undelivered orders are reversed.
          </p>
        </Panel>

        <div className="space-y-6">
          <Panel>
            <PanelHeader title="Share FUYL" className="mb-4" />
            <ShareCard code={expert.code} slug={expert.refSlug} url={d.refUrl} />
          </Panel>
          <Panel>
            <PanelHeader title="Recommend to a client" className="mb-4" />
            <RecommendForm products={PRODUCT_OPTIONS} />
          </Panel>
        </div>
      </div>

      <Panel className="mt-6">
        <PanelHeader title="Recommendations sent" />
        <RecommendationsTable items={d.recommendations} />
      </Panel>
      <Panel className="mt-6">
        <PanelHeader title="Payouts" />
        {d.payouts.length === 0 ? (
          <p className="text-muted-foreground">No payouts yet. Approved commission is paid monthly once it passes the {inr(plan.minPayout)} minimum.</p>
        ) : (
          <ul className="divide-y divide-line">
            {d.payouts.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span className="text-[16px] font-medium">{monthLabel(p.period)}</span>
                <span className="tabular">
                  {inr(p.net)} <span className="text-[14px] text-muted-foreground">after {inr(p.tds)} TDS</span>
                </span>
                <span className="text-[14px]">{p.status === "paid" ? `Paid${p.utr ? ` · UTR ${p.utr}` : ""}` : p.status === "failed" ? "Payment failed; moves to next month" : "Being paid"}</span>
                <Link href={`/earnings/statements/${p.id}`} className="text-forest underline">
                  Statement
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
