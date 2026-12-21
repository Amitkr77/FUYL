import type { Metadata } from "next";
import { Suspense } from "react";
import { ParamTabs } from "@/components/admin/filters";
import { RetryFailed } from "@/components/admin/template-editor";
import { PageHeader, PageSkeleton, Panel, Pill, td, th, type Tone } from "@/components/kit";
import { dayMonth, time12 } from "@/lib/format";
import { getMessages } from "@/server/admin-queries";

export const metadata: Metadata = { title: "Messages" };

const TONE: Record<string, Tone> = { sent: "approved", logged: "info", queued: "pending", failed: "danger", received: "solid" };
const STATUS_LABEL: Record<string, string> = { sent: "Sent", logged: "Logged (dev)", queued: "Queued", failed: "Failed", received: "Reply" };
const DELIVERY_LABEL: Record<string, string> = { delivered: "Delivered", read: "Read" };

/** Recipients are shown masked: enough to tell people apart, not to copy contact details out. */
function mask(r: string) {
  if (r.includes("@")) {
    const [u, d] = r.split("@");
    return `${u.slice(0, 2)}•••@${d}`;
  }
  return r.length > 6 ? `${r.slice(0, 3)}•••••${r.slice(-4)}` : r;
}

export default function MessagesPage(props: PageProps<"/admin/messages">) {
  return (
    <>
      <PageHeader title="Messages" eyebrow="Every WhatsApp and email the system sent, with failures, and WhatsApp replies people sent to FUYL. Failed messages are retried automatically by the scheduled job; you can also retry now." actions={<RetryFailed />} />
      <Suspense fallback={<PageSkeleton />}>
        <List searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function List({ searchParams }: { searchParams: PageProps<"/admin/messages">["searchParams"] }) {
  const sp = await searchParams;
  const status = typeof sp.status === "string" ? sp.status : "all";
  const rows = await getMessages(status);
  return (
    <>
      <ParamTabs
        param="status"
        fallback="all"
        options={[
          { value: "all", label: "All" },
          { value: "received", label: "WhatsApp replies" },
          { value: "failed", label: "Failed" },
          { value: "sent", label: "Sent" },
          { value: "logged", label: "Logged (dev)" },
        ]}
      />
      <Panel>
        {rows.length === 0 ? (
          <p className="py-6 text-center text-muted-foreground">No messages.</p>
        ) : (
          <div className="overflow-x-auto">
<table className="w-full min-w-[760px]">
            <thead>
              <tr className="border-b border-line">
                <th className={th}>When</th>
                <th className={th}>Template</th>
                <th className={th}>{status === "received" ? "From" : "To"}</th>
                <th className={th}>Status</th>
                <th className={`${th} text-right`}>Tries</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id} className="border-b border-line last:border-0">
                  <td className={td}>
                    {dayMonth(m.createdAt)}, {time12(m.createdAt)}
                  </td>
                  <td className={`${td} max-w-sm`}>
                    {m.status === "received" ? (
                      <>
                        <span className="text-[13px] text-muted-foreground">{m.senderName}</span>
                        <span className="block whitespace-pre-wrap break-words">{m.text}</span>
                      </>
                    ) : (
                      <span className="font-mono text-[13px]">{m.templateId}</span>
                    )}
                  </td>
                  <td className={td}>{m.status === "received" ? <a href={`https://wa.me/${m.recipient.replace(/^\+/, "")}`} className="text-forest hover:underline">{m.recipient}</a> : mask(m.recipient)}</td>
                  <td className={td}>
                    <Pill tone={TONE[m.status] ?? "neutral"}>{STATUS_LABEL[m.status] ?? m.status}</Pill>
                    {m.delivery && m.status === "sent" ? <span className="ml-2 text-[13px] text-muted-foreground">{DELIVERY_LABEL[m.delivery]}</span> : null}
                    {m.error ? <span className="block max-w-xs text-[13px] text-rose-ink">{m.error}</span> : null}
                  </td>
                  <td className={`${td} text-right tabular`}>{m.attempts}</td>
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
