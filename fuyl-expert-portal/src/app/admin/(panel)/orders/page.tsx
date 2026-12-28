import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { OrderReassign } from "@/components/admin/order-reassign";
import { ActButton } from "@/components/admin/ui";
import { markOrderDelivered } from "@/server/admin-actions";
import { PageHeader, PageSkeleton, Panel, Pill, Stat, td, th, type Tone } from "@/components/kit";
import { dayMonth, inr } from "@/lib/format";
import { getOrders } from "@/server/admin-queries";

export const metadata: Metadata = { title: "Orders" };

const RULE: Record<string, string> = {
  code: "Code",
  link: "Link",
  consultation_lead: "Consultation lead",
  repeat: "Repeat customer",
  manual: "Set by admin",
  self_order_blocked: "Self-order (blocked)",
  none: "No match",
};
/** Where the customer came from. Experts are paid the same rate either way; only admins see this. */
const CAME_FROM: Record<string, string> = { code: "Expert's customer", link: "Expert's customer", fuyl_lead: "FUYL lead" };
const STATUS_TONE: Record<string, Tone> = { pending: "pending", approved: "approved", paid: "solid", reversed: "danger", unattributed: "neutral" };

export default function OrdersPage(props: PageProps<"/admin/orders">) {
  return (
    <>
      <PageHeader title="Orders" eyebrow="Store orders with the rule that credited an expert. Fix an attribution here before the order goes into a payout." />
      <Suspense fallback={<PageSkeleton />}>
        <Orders searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

async function Orders({ searchParams }: { searchParams: PageProps<"/admin/orders">["searchParams"] }) {
  const sp = await searchParams;
  const f = { expert: one(sp.expert), rule: one(sp.rule), days: one(sp.days), q: one(sp.q) };
  const { rows, totals, experts, assignable, days } = await getOrders(f);
  const field = "h-11 rounded-xl border border-line bg-white/70 px-3 text-[15px]";
  return (
    <>
      <form className="mb-5 flex flex-wrap items-end gap-2" action="/admin/orders">
        <label className="text-[14px]">
          <span className="mb-1 block text-muted-foreground">Order number</span>
          <input name="q" defaultValue={f.q} className={`${field} w-44`} />
        </label>
        <label className="text-[14px]">
          <span className="mb-1 block text-muted-foreground">Expert</span>
          <select name="expert" defaultValue={f.expert ?? ""} className={field}>
            <option value="">Everyone</option>
            <option value="none">Unattributed</option>
            {experts.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[14px]">
          <span className="mb-1 block text-muted-foreground">Rule</span>
          <select name="rule" defaultValue={f.rule ?? ""} className={field}>
            <option value="">Any</option>
            {Object.entries(RULE).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[14px]">
          <span className="mb-1 block text-muted-foreground">Period</span>
          <select name="days" defaultValue={String(days)} className={field}>
            {[7, 30, 90, 365].map((d) => (
              <option key={d} value={d}>
                Last {d} days
              </option>
            ))}
          </select>
        </label>
        <button className="h-11 rounded-xl bg-forest px-5 text-[15px] font-semibold text-white">Filter</button>
      </form>

      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Orders" value={String(totals.orders)} />
        <Stat label="Net value (not returned)" value={inr(totals.net)} />
        <Stat label="Commission" value={inr(totals.commission)} />
        <Stat label="Unattributed" value={String(totals.unattributed)} />
      </div>

      <Panel>
        {rows.length === 0 ? (
          <p className="py-6 text-center text-muted-foreground">No orders match.</p>
        ) : (
          <div className="overflow-x-auto">
<table className="w-full min-w-[1080px]">
            <thead>
              <tr className="border-b border-line">
                <th className={th}>Order</th>
                <th className={th}>Placed</th>
                <th className={th}>Customer</th>
                <th className={th}>Product</th>
                <th className={`${th} text-right`}>Net</th>
                <th className={th}>Expert</th>
                <th className={th}>Customer from</th>
                <th className={th}>Rule</th>
                <th className={`${th} text-right`}>Commission</th>
                <th className={th}>Status</th>
                <th className={th} />
              </tr>
            </thead>
            <tbody>
              {rows.map((o) => (
                <tr key={o.id} className="border-b border-line last:border-0">
                  <td className={`${td} font-mono text-[14px]`}>{o.storeOrderId}</td>
                  <td className={td}>{dayMonth(o.placedAt)}</td>
                  <td className={td}>
                    {o.customerFirstName}
                    <span className="block text-[13px] text-muted-foreground">
                      {o.customerCity}
                      {o.isRepeat ? " · repeat" : ""}
                    </span>
                  </td>
                  <td className={td}>
                    {o.product}
                    {o.units > 1 ? ` × ${o.units}` : ""}
                  </td>
                  <td className={`${td} text-right tabular`}>{inr(o.grossValue ?? o.netValue)}</td>
                  <td className={td}>
                    {o.expertId ? (
                      <Link href={`/admin/experts/${o.expertId}`} className="text-forest hover:underline">
                        {o.expertName ?? o.expertId}
                      </Link>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className={td}>{o.source ? CAME_FROM[o.source] : <span className="text-muted-foreground">—</span>}</td>
                  <td className={td}>
                    {RULE[o.rule ?? "none"] ?? o.rule}
                    {o.code ? <span className="block font-mono text-[13px] text-muted-foreground">{o.code}</span> : null}
                  </td>
                  <td className={`${td} text-right tabular`}>{o.expertId ? inr(o.commission) : "—"}</td>
                  <td className={td}>
                    <Pill tone={o.state === "returned" ? "danger" : (STATUS_TONE[o.status] ?? "neutral")}>{o.state === "returned" ? "Returned" : o.status}</Pill>
                  </td>
                  <td className={td}>
                    <div className="flex flex-wrap gap-2">
                      {o.state === "placed" ? (
                        <ActButton action={markOrderDelivered.bind(null, o.id)} confirm={`Mark order ${o.storeOrderId} as delivered? Use this only when you've checked delivery with the courier.`}>
                          Mark delivered
                        </ActButton>
                      ) : null}
                      {o.paidOutIn || o.payoutId ? null : <OrderReassign orderId={o.id} storeOrderId={o.storeOrderId} current={o.expertId} experts={assignable} />}
                    </div>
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
