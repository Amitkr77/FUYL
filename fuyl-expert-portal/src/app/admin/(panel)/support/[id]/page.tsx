import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActButton, KV } from "@/components/admin/ui";
import { unlockExpertEdits } from "@/server/support-actions";
import { SupportActions } from "@/components/admin/support-actions";
import { PageHeader, PageSkeleton, Panel, PanelHeader, Pill, type Tone } from "@/components/kit";
import type { SupportEntry, SupportStatus } from "@/lib/domain/types";
import { CONSULT_LABEL, dayMonthLong, formatPhone, time12 } from "@/lib/format";
import { SUPPORT_CATEGORY_LABEL, SUPPORT_STATUS_LABEL } from "@/lib/support";
import { requireAdmin } from "@/server/admin-session";
import { bookingLabel, getSupportRequest } from "@/server/support";

export const metadata: Metadata = { title: "Help request" };

const STATUS_TONE: Record<SupportStatus, Tone> = { open: "pending", in_progress: "info", resolved: "approved" };
const KIND: Record<SupportEntry["kind"], string> = { note: "Internal note", reply: "Emailed to the customer", status: "Status" };

export default function SupportRequestPage(props: PageProps<"/admin/support/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Detail params={props.params} />
    </Suspense>
  );
}

async function Detail({ params }: { params: PageProps<"/admin/support/[id]">["params"] }) {
  const { id } = await params;
  await requireAdmin();
  const s = await getSupportRequest(id);
  if (!s) notFound();
  const when = (iso: string) => `${dayMonthLong(iso)}, ${time12(iso)}`;
  return (
    <>
      <Link href="/admin/support" className="text-[14px] text-muted-foreground hover:text-foreground">
        ← Support
      </Link>
      <PageHeader
        eyebrow={`${s.ref} · received ${when(s.createdAt)}`}
        title={SUPPORT_CATEGORY_LABEL[s.category]}
        actions={
          <div className="flex items-center gap-2">
            {s.urgent && s.status !== "resolved" ? <Pill tone="danger">Urgent</Pill> : null}
            <Pill tone={STATUS_TONE[s.status]}>{SUPPORT_STATUS_LABEL[s.status]}</Pill>
          </div>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          <Panel>
            <PanelHeader title={`Message from ${s.name}`} />
            <p className="text-[16px] leading-relaxed whitespace-pre-wrap">{s.message}</p>
          </Panel>
          <Panel>
            <PanelHeader title="Reply and notes" />
            <SupportActions id={s.id} status={s.status} email={s.email} firstName={s.name.split(" ")[0]} />
          </Panel>
          {s.thread.length ? (
            <Panel>
              <PanelHeader title="History" />
              <ol className="divide-y divide-line">
                {[...s.thread].reverse().map((t, i) => (
                  <li key={i} className="py-3">
                    <p className="text-[13px] text-muted-foreground">
                      {KIND[t.kind]} · {t.byName ?? t.by} · {when(t.at)}
                    </p>
                    <p className={`mt-1 text-[15px] whitespace-pre-wrap ${t.kind === "note" ? "rounded-xl bg-ember-wash/60 p-3" : ""}`}>{t.text}</p>
                  </li>
                ))}
              </ol>
            </Panel>
          ) : null}
        </div>
        <div className="space-y-6">
          <Panel>
            <PanelHeader title="Customer" />
            <dl className="divide-y divide-line">
              <KV k="Name">{s.name}</KV>
              <KV k="Email">
                <a href={`mailto:${s.email}?subject=${encodeURIComponent(`Re: your message to FUYL (${s.ref})`)}`} className="text-pine hover:underline">
                  {s.email}
                </a>
              </KV>
              <KV k="Phone">{s.phone ? <a href={`tel:${s.phone}`} className="text-pine hover:underline">{formatPhone(s.phone)}</a> : null}</KV>
            </dl>
          </Panel>
          {s.fromExpert ? (
            <Panel>
              <PanelHeader title="Expert" aside={s.topic} />
              <dl className="divide-y divide-line">
                <KV k="Expert">
                  {s.expertId ? (
                    <Link href={`/admin/experts/${s.expertId}`} className="text-pine hover:underline">
                      {s.name}
                    </Link>
                  ) : (
                    s.name
                  )}
                </KV>
              </dl>
              <p className="mt-3 text-[15px] text-muted-foreground">
                Approved experts can&apos;t edit their details or commercials. If they need to change their profile or payout details themselves, open them for 48 hours.
                Commercials are changed from the expert&apos;s page.
              </p>
              <div className="mt-3">
                <ActButton action={unlockExpertEdits.bind(null, s.id)} confirm={`Let ${s.name} edit their profile and payout details for 48 hours?`}>
                  Open details for edits (48 h)
                </ActButton>
              </div>
            </Panel>
          ) : null}
          <Panel className={s.fromExpert ? "hidden" : undefined}>
            <PanelHeader title="Consultation" />
            {s.booking ? (
              <dl className="divide-y divide-line">
                <KV k="When">{bookingLabel(s.booking.slotStart)}</KV>
                <KV k="Expert">{s.booking.expertId ? <Link href={`/admin/experts/${s.booking.expertId}`} className="text-pine hover:underline">{s.booking.expertName}</Link> : "Not assigned yet"}</KV>
                <KV k="Status">{CONSULT_LABEL[s.booking.status]}</KV>
                <KV k="Booked as">
                  {s.booking.name} · {formatPhone(s.booking.phone)}
                </KV>
                <KV k="Queue">
                  <Link href={`/admin/queue?focus=${s.booking.requestId}`} className="text-pine hover:underline">
                    Open in the consultation queue
                  </Link>
                </KV>
              </dl>
            ) : (
              <p className="text-[15px] text-muted-foreground">Not linked to a booking. The customer came to the help page directly; search the queue by their name or phone if it&apos;s about a call.</p>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
