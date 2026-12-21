import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { GenerateBatch } from "@/components/admin/payout-actions";
import { PageHeader, PageSkeleton, Panel, Pill, td, th } from "@/components/kit";
import { BATCH_LABEL, dayMonthLong, inr, monthYear } from "@/lib/format";
import { getBatches } from "@/server/admin-queries";

export const metadata: Metadata = { title: "Payouts" };

export default function PayoutsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Batches />
    </Suspense>
  );
}

async function Batches() {
  const { batches, payoutDay } = await getBatches();
  const open = batches.find((b) => b.status === "draft" || b.status === "approved");
  return (
    <>
      <PageHeader
        title="Payouts"
        eyebrow={`Monthly batches, paid around day ${payoutDay}. Commission past its hold period goes in; TDS is worked out per financial year; returns after payment are deducted.`}
        actions={open ? null : <GenerateBatch />}
      />
      <ol className="mb-6 grid gap-3 text-[14px] sm:grid-cols-4">
        {["Prepare: an admin builds the batch", "Approve: a super admin checks and locks it", "Pay: from the bank, using the CSV", "Record: add each UTR; experts get their statement"].map((s, i) => (
          <li key={s} className="rounded-xl glass p-3">
            <span className="mr-1 font-semibold text-forest">{i + 1}.</span>
            {s}
          </li>
        ))}
      </ol>
      <Panel>
        {batches.length === 0 ? (
          <p className="py-6 text-center text-muted-foreground">No batches yet.</p>
        ) : (
          <div className="overflow-x-auto">
<table className="w-full min-w-[720px]">
            <thead>
              <tr className="border-b border-line">
                <th className={th}>Month</th>
                <th className={th}>Status</th>
                <th className={`${th} text-right`}>Experts</th>
                <th className={`${th} text-right`}>Commission</th>
                <th className={`${th} text-right`}>TDS</th>
                <th className={`${th} text-right`}>Net</th>
                <th className={th}>Created</th>
              </tr>
            </thead>
            <tbody>
              {batches.map((b) => (
                <tr key={b.id} className="border-b border-line last:border-0">
                  <td className={td}>
                    <Link href={`/admin/payouts/${b.id}`} className="font-semibold text-forest hover:underline">
                      {monthYear(`${b.period}-01T12:00:00+05:30`)}
                    </Link>
                  </td>
                  <td className={td}>
                    <Pill tone={b.status === "paid" ? "solid" : b.status === "approved" ? "approved" : b.status === "closed" ? "neutral" : "pending"}>{BATCH_LABEL[b.status]}</Pill>
                  </td>
                  <td className={`${td} text-right tabular`}>
                    {b.count}
                    {b.skipped.length ? <span className="block text-[13px] text-muted-foreground">{b.skipped.length} held back</span> : null}
                  </td>
                  <td className={`${td} text-right tabular`}>{inr(b.gross)}</td>
                  <td className={`${td} text-right tabular`}>{inr(b.tds)}</td>
                  <td className={`${td} text-right font-semibold tabular`}>{inr(b.net)}</td>
                  <td className={td}>{dayMonthLong(b.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
</div>
        )}
      </Panel>
    </>
  );
}
