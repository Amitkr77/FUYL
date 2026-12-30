import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BulkSender } from "@/components/admin/bulk-whatsapp";
import { ParamTabs } from "@/components/admin/filters";
import { PageHeader, PageSkeleton, Panel, Pill, Stat, td, th, type Tone } from "@/components/kit";
import { buttonVariants } from "@/components/ui/button";
import { dayMonth, time12 } from "@/lib/format";
import { requireAdmin } from "@/server/admin-session";
import { broadcastDetail } from "@/server/broadcasts";

export const metadata: Metadata = { title: "Bulk WhatsApp" };

const n = (x: number) => x.toLocaleString("en-IN");
const mask = (p: string) => (p.length > 6 ? `${p.slice(0, 3)}•••••${p.slice(-4)}` : p);
const STATUS: Record<string, [string, Tone]> = {
  queued: ["Waiting", "neutral"],
  sending: ["Sending", "pending"],
  sent: ["Sent", "info"],
  logged: ["Logged (dev)", "info"],
  failed: ["Failed", "danger"],
  cancelled: ["Not sent", "neutral"],
};

export default function BroadcastPage(props: PageProps<"/admin/broadcasts/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content {...props} />
    </Suspense>
  );
}

async function Content({ params, searchParams }: PageProps<"/admin/broadcasts/[id]">) {
  await requireAdmin("super_admin");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const filter = typeof sp.show === "string" ? sp.show : "all";
  const d = await broadcastDetail(id, filter);
  if (!d) notFound();
  const { broadcast: b, recipients } = d;
  const c = b.counts;
  const done = b.total - c.queued;
  const left = b.skipped.optedOut + b.skipped.invalid + b.skipped.duplicate;
  return (
    <>
      <PageHeader
        eyebrow={<Link href="/admin/broadcasts" className="hover:underline">← Bulk WhatsApp</Link>}
        title={b.name}
        actions={c.failed ? <a href={`/api/admin/broadcasts/${b.id}/failed`} className={buttonVariants({ variant: "outline" })}>Download failed ({n(c.failed)})</a> : undefined}
      />
      <p className="-mt-4 mb-6 text-[15px] text-muted-foreground">
        <span className="font-mono">{b.templateName}</span>, started {dayMonth(b.createdAt)} at {time12(b.createdAt)}
        {b.createdByName ? ` by ${b.createdByName}` : ""}.
        {left ? ` Left out before sending: ${[b.skipped.optedOut ? `${n(b.skipped.optedOut)} replied STOP` : "", b.skipped.invalid ? `${n(b.skipped.invalid)} invalid` : "", b.skipped.duplicate ? `${n(b.skipped.duplicate)} repeated` : ""].filter(Boolean).join(", ")}.` : ""}
      </p>

      <div className="mb-6 space-y-3">
        <div className="h-3 overflow-hidden rounded-full bg-white/70 ring-1 ring-line" role="progressbar" aria-valuemin={0} aria-valuemax={b.total} aria-valuenow={done} aria-label="Sent so far">
          <div className="h-full rounded-full bg-pine transition-[width]" style={{ width: `${b.total ? (done / b.total) * 100 : 100}%` }} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[15px]">
            {b.status === "sending" ? `${n(done)} of ${n(b.total)} processed` : b.status === "cancelled" ? `Stopped: ${n(c.cancelled)} not sent` : `Finished${b.finishedAt ? ` ${dayMonth(b.finishedAt)} at ${time12(b.finishedAt)}` : ""}`}
          </p>
          <BulkSender id={b.id} sending={b.status === "sending"} waiting={c.queued} />
        </div>
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Stat label="People" value={n(b.total)} />
        <Stat label="Sent" value={n(c.sent)} />
        <Stat label="Delivered" value={n(c.delivered)} sub={c.sent ? `${Math.round((c.delivered / c.sent) * 100)}% of sent` : undefined} />
        <Stat label="Read" value={n(c.read)} sub={c.delivered ? `${Math.round((c.read / c.delivered) * 100)}% of delivered` : undefined} />
        <Stat label="Failed" value={n(c.failed)} />
      </div>

      <Panel>
        <ParamTabs
          param="show"
          fallback="all"
          options={[
            { value: "all", label: "Everyone", count: b.total },
            { value: "waiting", label: "Waiting", count: c.queued },
            { value: "read", label: "Read", count: c.read },
            { value: "failed", label: "Failed", count: c.failed },
          ]}
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px]">
            <thead>
              <tr>
                <th className={th}>Name</th>
                <th className={th}>Number</th>
                <th className={th}>Status</th>
                <th className={th}>Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {recipients.map((r) => {
                const [label, tone] = r.delivery === "read" ? ["Read", "approved" as Tone] : r.delivery === "delivered" ? ["Delivered", "confirmed" as Tone] : (STATUS[r.status] ?? [r.status, "neutral" as Tone]);
                return (
                  <tr key={r.id}>
                    <td className={td}>{r.name || <span className="text-muted-foreground">(no name)</span>}</td>
                    <td className={`${td} tabular`}>{mask(r.phone)}</td>
                    <td className={td}>
                      <Pill tone={tone}>{label}</Pill>
                    </td>
                    <td className={`${td} text-[14px] text-muted-foreground`}>{r.error ?? (r.sentAt ? `Sent ${time12(r.sentAt)}` : "")}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {d.shown > recipients.length ? <p className="mt-3 text-[14px] text-muted-foreground">Showing the first {n(recipients.length)} of {n(d.shown)}.</p> : null}
      </Panel>
    </>
  );
}
