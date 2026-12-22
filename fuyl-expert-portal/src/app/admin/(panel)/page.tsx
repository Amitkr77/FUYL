import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader, PageSkeleton, Panel, PanelHeader, Pill, Stat } from "@/components/kit";
import { BATCH_LABEL, inr, monthYear } from "@/lib/format";
import { getOverview } from "@/server/admin-queries";
import { goLiveChecks, type GoLiveCheck } from "@/server/go-live";
import { supportCounts } from "@/server/support";

export const metadata: Metadata = { title: "Overview" };

export default function AdminHome(props: PageProps<"/admin">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Overview searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Overview({ searchParams }: { searchParams: PageProps<"/admin">["searchParams"] }) {
  const sp = await searchParams;
  const [d, support] = await Promise.all([getOverview(), supportCounts()]);
  const todo = [
    { href: "/admin/applications", n: d.todo.applications, label: "applications to review" },
    { href: "/admin/queue", n: d.todo.waiting, label: "consultation requests to confirm" },
    { href: "/admin/queue", n: d.todo.released, label: "requests past their hold time (slot released)", danger: true },
    { href: "/admin/support", n: support.urgent, label: "urgent help requests (joining problems)", danger: true },
    { href: "/admin/support", n: support.open, label: "new help requests from customers" },
    { href: "/admin/content", n: d.todo.content, label: "content items to review" },
    { href: "/admin/orders?expert=none", n: d.todo.unattributed, label: "unattributed orders in 30 days" },
    { href: "/admin/messages?status=failed", n: d.todo.failedMsgs, label: "messages failed in the last day", danger: true },
  ];
  const pct = (v: number | null) => (v === null ? "—" : `${v}%`);
  return (
    <>
      {sp.denied ? <p className="mb-5 rounded-xl bg-rose p-4 text-rose-ink">That page is for super admins only.</p> : null}
      <PageHeader eyebrow={`Signed in as ${d.admin.name}`} title="Programme overview" />
      {d.admin.role === "super_admin" ? <GoLive checks={await goLiveChecks()} /> : null}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Stat label="Active experts (30 days)" value={d.kpis.activeExperts} sub="At least one attributed order" dark />
        <Stat label="Consultation show rate" value={pct(d.kpis.showRate)} sub="Completed ÷ held calls" />
        <Stat label="Lead-to-order conversion" value={pct(d.kpis.leadConversion)} sub="Within the attribution window" />
        <Stat label="Expert-driven revenue share" value={pct(d.kpis.expertShare)} sub={`${inr(d.kpis.expertNet)} via experts`} />
        <Stat label="Time to confirm" value={d.kpis.confirmHours === null ? "—" : `${d.kpis.confirmHours.toFixed(1)} h`} sub="Request → confirmation" />
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Panel>
          <PanelHeader title="Needs attention" />
          <ul className="divide-y divide-line">
            {todo.map((t) => (
              <li key={t.label}>
                <Link href={t.href} className="flex items-center gap-4 py-3 text-[16px] hover:text-pine">
                  <span className={`w-12 text-right text-[22px] font-semibold tabular ${t.n && t.danger ? "text-rose-ink" : ""}`}>{t.n}</span>
                  <span className={t.n ? "" : "text-muted-foreground"}>{t.label}</span>
                </Link>
              </li>
            ))}
            {d.todo.openBatch ? (
              <li>
                <Link href={`/admin/payouts/${d.todo.openBatch._id}`} className="flex items-center gap-4 py-3 text-[16px] hover:text-pine">
                  <span className="w-12 text-right">
                    <Pill tone="pending">{BATCH_LABEL[d.todo.openBatch.status as keyof typeof BATCH_LABEL] ?? d.todo.openBatch.status}</Pill>
                  </span>
                  {monthYear(`${d.todo.openBatch.period}-01T12:00:00+05:30`)} payout batch is open
                </Link>
              </li>
            ) : null}
          </ul>
        </Panel>
        <Panel>
          <PanelHeader title="Integrations" />
          <ul className="space-y-3 text-[15px]">
            {(
              [
                ["WhatsApp (Meta Cloud API)", d.integrations.whatsapp, "Messages are only printed in development"],
                ["Email (SMTP)", d.integrations.email, "Emails are only printed in development"],
                ["Google Calendar and Meet", d.integrations.calendar, "Connect a Google account in Settings; until then, paste a meeting link when confirming"],
                ["Shopify discount codes", d.integrations.shopify, "Expert codes aren't created in Shopify until the store is connected"],
                ["Store order webhooks", d.integrations.store, "No orders arrive until a webhook secret is set"],
                ["Scheduled jobs (cron)", d.integrations.cron, "Hold expiry and reminders need /api/cron every 5 minutes"],
              ] as const
            ).map(([name, on, off]) => (
              <li key={name} className="flex items-start justify-between gap-3">
                <span>
                  <span className="font-medium">{name}</span>
                  {on ? null : <span className="block text-sm text-muted-foreground">{off}</span>}
                </span>
                <Pill tone={on ? "approved" : "neutral"}>{on ? "Connected" : "Not set up"}</Pill>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}

/** Shown to super admins until every check passes; then it disappears. */
function GoLive({ checks }: { checks: GoLiveCheck[] }) {
  const open = checks.filter((c) => !c.ok);
  if (!open.length) return null;
  const blocking = open.filter((c) => c.required).length;
  return (
    <Panel className="mb-6">
      <PanelHeader
        title="Before going live"
        aside={
          <Pill tone={blocking ? "danger" : "pending"}>
            {blocking ? `${blocking} to fix` : `${open.length} recommended`}
          </Pill>
        }
      />
      <p className="mb-4 text-[15px] text-muted-foreground">
        {blocking
          ? "Fix these before real experts and customers use the site. This list disappears once everything is set."
          : "The site is ready for real use. These would still make it work better."}
      </p>
      <ul className="space-y-3 text-[15px]">
        {open.map((c) => (
          <li key={c.label} className="flex items-start gap-3">
            <span className={`mt-1.5 size-2.5 shrink-0 rounded-full ${c.required ? "bg-rose-ink" : "bg-ember-ink"}`} aria-hidden />
            <span className="min-w-0">
              <span className="font-medium">{c.label}</span>
              {c.required ? null : <span className="text-muted-foreground"> (recommended)</span>}
              <span className="block text-muted-foreground">{c.fix}</span>
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
