import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader, PageSkeleton, Panel, Pill, td, th } from "@/components/kit";
import { buttonVariants } from "@/components/ui/button";
import { dayMonth, time12 } from "@/lib/format";
import { requireAdmin } from "@/server/admin-session";
import { listBroadcasts } from "@/server/broadcasts";

export const metadata: Metadata = { title: "Bulk WhatsApp" };

const n = (x: number) => x.toLocaleString("en-IN");

export default function BroadcastsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  await requireAdmin("super_admin");
  const { rows, optOuts } = await listBroadcasts();
  return (
    <>
      <PageHeader
        title="Bulk WhatsApp"
        eyebrow={`Send an approved WhatsApp template to a list from an Excel or CSV file. ${optOuts ? `${n(optOuts)} ${optOuts === 1 ? "person has" : "people have"} replied STOP and are always left out.` : "Anyone who replies STOP is left out of every future send."}`}
        actions={
          <Link href="/admin/broadcasts/new" className={buttonVariants()}>
            New bulk message
          </Link>
        }
      />
      <Panel>
        {rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px]">
              <thead>
                <tr>
                  <th className={th}>Send</th>
                  <th className={th}>When</th>
                  <th className={`${th} text-right`}>People</th>
                  <th className={`${th} text-right`}>Delivered</th>
                  <th className={`${th} text-right`}>Read</th>
                  <th className={`${th} text-right`}>Failed</th>
                  <th className={th}>Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((b) => (
                  <tr key={b.id}>
                    <td className={td}>
                      <Link href={`/admin/broadcasts/${b.id}`} className="font-semibold text-pine hover:underline">
                        {b.name}
                      </Link>
                      <p className="font-mono text-[13px] text-muted-foreground">{b.templateName}</p>
                    </td>
                    <td className={td}>
                      {dayMonth(b.createdAt)}, {time12(b.createdAt)}
                      {b.createdByName ? <p className="text-[13px] text-muted-foreground">by {b.createdByName}</p> : null}
                    </td>
                    <td className={`${td} text-right tabular`}>{n(b.total)}</td>
                    <td className={`${td} text-right tabular`}>{n(b.counts.delivered)}</td>
                    <td className={`${td} text-right tabular`}>{n(b.counts.read)}</td>
                    <td className={`${td} text-right tabular`}>{b.counts.failed ? <span className="text-rose-ink">{n(b.counts.failed)}</span> : 0}</td>
                    <td className={td}>
                      {b.status === "sending" ? <Pill tone="pending">Sending</Pill> : b.status === "cancelled" ? <Pill tone="neutral">Stopped</Pill> : <Pill tone="approved">Done</Pill>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-[15px] text-muted-foreground">No bulk messages yet. Start with New bulk message.</p>
        )}
      </Panel>
    </>
  );
}
