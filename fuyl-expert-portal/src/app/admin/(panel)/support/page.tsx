import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ParamTabs } from "@/components/admin/filters";
import { PageHeader, PageSkeleton, Panel, Pill, type Tone } from "@/components/kit";
import type { SupportStatus } from "@/lib/domain/types";
import { dayMonthLong, time12 } from "@/lib/format";
import { SUPPORT_CATEGORY_LABEL, SUPPORT_STATUS_LABEL } from "@/lib/support";
import { getSupportInbox, type SupportView } from "@/server/support";

export const metadata: Metadata = { title: "Support" };

const STATUS_TONE: Record<SupportStatus, Tone> = { open: "pending", in_progress: "info", resolved: "approved" };
const VIEWS: SupportView[] = ["open", "in_progress", "resolved", "all"];
const th = "px-4 py-3 text-left text-[13px] font-medium text-muted-foreground";
const td = "px-4 py-3 align-top";

export default function SupportPage(props: PageProps<"/admin/support">) {
  return (
    <>
      <PageHeader title="Support" eyebrow="Help requests from customers. Urgent ones (can't join, expert didn't join, around the call time) come first." />
      <Suspense fallback={<PageSkeleton />}>
        <Inbox searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function Inbox({ searchParams }: { searchParams: PageProps<"/admin/support">["searchParams"] }) {
  const sp = await searchParams;
  const view = VIEWS.includes(sp.status as SupportView) ? (sp.status as SupportView) : "open";
  const { items, counts } = await getSupportInbox(view);
  return (
    <>
      <ParamTabs
        param="status"
        fallback="open"
        options={[
          { value: "open", label: "New", count: counts.open },
          { value: "in_progress", label: "In progress", count: counts.in_progress },
          { value: "resolved", label: "Resolved", count: counts.resolved },
          { value: "all", label: "All", count: counts.open + counts.in_progress + counts.resolved },
        ]}
      />
      <Panel className="p-0">
        {items.length === 0 ? (
          <p className="py-10 text-center text-muted-foreground">{view === "open" ? "No new help requests." : "Nothing here."}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-[15px]">
              <thead className="border-b border-line">
                <tr>
                  <th className={th}>Request</th>
                  <th className={th}>From</th>
                  <th className={th}>Consultation</th>
                  <th className={th}>Received</th>
                  <th className={th}>Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {items.map((s) => (
                  <tr key={s.id} className={s.urgent && s.status !== "resolved" ? "bg-rose/40" : undefined}>
                    <td className={td}>
                      <Link href={`/admin/support/${s.id}`} className="font-semibold text-pine hover:underline">
                        {SUPPORT_CATEGORY_LABEL[s.category]}
                      </Link>
                      <span className="mt-0.5 block text-[13px] text-muted-foreground">
                        {s.ref}
                        {s.urgent && s.status !== "resolved" ? <Pill tone="danger" className="ml-2 h-5 px-2 text-[12px]">Urgent</Pill> : null}
                      </span>
                      <span className="mt-1 line-clamp-2 block max-w-[360px] text-[14px] text-muted-foreground">{s.message}</span>
                    </td>
                    <td className={td}>
                      {s.name}
                      <span className="block text-[13px] text-muted-foreground">{s.email}</span>
                    </td>
                    <td className={td}>
                      {s.slotStart ? (
                        <>
                          {dayMonthLong(s.slotStart)}, {time12(s.slotStart)}
                          <span className="block text-[13px] text-muted-foreground">{s.expertName ?? "No expert yet"}</span>
                        </>
                      ) : (
                        <span className="text-muted-foreground">Not linked</span>
                      )}
                    </td>
                    <td className={`${td} whitespace-nowrap`}>
                      {dayMonthLong(s.createdAt)}
                      <span className="block text-[13px] text-muted-foreground">{time12(s.createdAt)}</span>
                    </td>
                    <td className={td}>
                      <Pill tone={STATUS_TONE[s.status]}>{SUPPORT_STATUS_LABEL[s.status]}</Pill>
                    </td>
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
