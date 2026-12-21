import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BatchActions, PayoutRowActions } from "@/components/admin/payout-actions";
import { PageHeader, PageSkeleton, Panel, PanelHeader, Pill, Stat, td, th } from "@/components/kit";
import { dayMonthLong, inr, monthYear, PAYOUT_LABEL } from "@/lib/format";
import { getBatch } from "@/server/admin-queries";

export const metadata: Metadata = { title: "Payout batch" };

export default function BatchPage(props: PageProps<"/admin/payouts/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Batch params={props.params} />
    </Suspense>
  );
}

async function Batch({ params }: { params: PageProps<"/admin/payouts/[id]">["params"] }) {
  const { id } = await params;
  const d = await getBatch(id);
  if (!d) notFound();
  const { batch: b, payouts, admin } = d;
  const unpaid = payouts.filter((p) => p.status === "approved").length;
  return (
    <>
      <PageHeader
        eyebrow={
          <Link href="/admin/payouts" className="hover:underline">
            ← Payouts
          </Link>
        }
        title={`${monthYear(`${b.period}-01T12:00:00+05:30`)} payouts`}
        actions={<BatchActions id={b.id} status={b.status} superAdmin={admin.role === "super_admin"} unpaid={unpaid} />}
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Experts" value={String(b.count)} sub={b.status === "approved" ? `${unpaid} still to pay` : undefined} />
        <Stat label="Commission" value={inr(b.gross)} />
        <Stat label="TDS" value={inr(b.tds)} />
        <Stat label="Net to pay" value={inr(b.net)} dark />
      </div>
      <p className="mb-4 text-[14px] text-muted-foreground">
        Prepared {dayMonthLong(b.createdAt)}
        {b.approvedAt ? ` · approved ${dayMonthLong(b.approvedAt)}` : ""}
      </p>

      <Panel className="mb-6">
        <PanelHeader title="Payouts" />
        {payouts.length === 0 ? (
          <p className="py-4 text-muted-foreground">No one is due a payout in this batch.</p>
        ) : (
          <div className="overflow-x-auto">
<table className="w-full min-w-[860px]">
            <thead>
              <tr className="border-b border-line">
                <th className={th}>Expert</th>
                <th className={th}>Pays to</th>
                <th className={`${th} text-right`}>Orders</th>
                <th className={`${th} text-right`}>Commission</th>
                <th className={`${th} text-right`}>TDS</th>
                <th className={`${th} text-right`}>Net</th>
                <th className={th}>Status</th>
                <th className={th} />
              </tr>
            </thead>
            <tbody>
              {payouts.map((p) => (
                <tr key={p.id} className="border-b border-line last:border-0">
                  <td className={td}>
                    <Link href={`/admin/experts/${p.expertId}`} className="text-forest hover:underline">
                      {p.expertName}
                    </Link>
                    {p.code ? <span className="block font-mono text-[13px] text-muted-foreground">{p.code}</span> : null}
                  </td>
                  <td className={td}>{p.payoutLabel ?? p.method ?? "—"}</td>
                  <td className={`${td} text-right tabular`}>{p.orderIds.length}</td>
                  <td className={`${td} text-right tabular`}>{inr(p.gross)}</td>
                  <td className={`${td} text-right tabular`}>{inr(p.tds)}</td>
                  <td className={`${td} text-right font-semibold tabular`}>{inr(p.net)}</td>
                  <td className={td}>
                    <Pill tone={p.status === "paid" ? "solid" : p.status === "failed" ? "danger" : p.status === "approved" ? "approved" : "pending"}>{PAYOUT_LABEL[p.status]}</Pill>
                    {p.utr ? <span className="block font-mono text-[13px]">{p.utr}</span> : null}
                    {p.failureReason ? <span className="block text-[13px] text-rose-ink">{p.failureReason}</span> : null}
                  </td>
                  <td className={td}>
                    <div className="flex flex-wrap justify-end gap-2">
                      {p.status === "approved" ? <PayoutRowActions id={p.id} name={p.expertName} /> : null}
                      <Link href={`/admin/payouts/statement/${p.id}`} className="self-center text-[14px] text-forest underline">
                        Statement
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
</div>
        )}
      </Panel>

      {b.skipped.length ? (
        <Panel>
          <PanelHeader title="Held back this month" aside="Their commission stays in the pool for the next batch." />
          <div className="overflow-x-auto">
<table className="w-full min-w-[560px]">
            <thead>
              <tr className="border-b border-line">
                <th className={th}>Expert</th>
                <th className={th}>Why</th>
                <th className={`${th} text-right`}>Commission</th>
              </tr>
            </thead>
            <tbody>
              {b.skipped.map((s) => (
                <tr key={s.expertId} className="border-b border-line last:border-0">
                  <td className={td}>
                    <Link href={`/admin/experts/${s.expertId}`} className="text-forest hover:underline">
                      {s.name}
                    </Link>
                  </td>
                  <td className={td}>{s.reason}</td>
                  <td className={`${td} text-right tabular`}>{inr(s.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
</div>
        </Panel>
      ) : null}
    </>
  );
}
