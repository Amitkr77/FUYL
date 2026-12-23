import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ShopifySync } from "@/components/admin/shopify-sync";
import { PageHeader, PageSkeleton, Panel, Pill, Stat, td, th, type Tone } from "@/components/kit";
import { dayMonth, dayMonthLong, inr } from "@/lib/format";
import { getCouponUsage } from "@/server/admin-queries";
import type { CouponOrder } from "@/server/shopify-orders";

export const metadata: Metadata = { title: "Coupon usage" };

const PORTAL: Record<CouponOrder["portal"], { label: string; tone: Tone }> = {
  credited: { label: "Credited to this expert", tone: "approved" },
  other_expert: { label: "Credited to another expert", tone: "info" },
  not_credited: { label: "In the portal, not credited", tone: "pending" },
  missing: { label: "Not in the portal yet", tone: "danger" },
};
const KIND = { main: "Code", campaign: "Campaign code", proposed: "Proposed code (not live yet)" } as const;

export default function CouponsPage() {
  return (
    <>
      <PageHeader title="Coupon usage" eyebrow="Each expert's discount codes and the Shopify orders that used them, read live from Shopify. Shopify shares the last 60 days of orders." />
      <Suspense fallback={<PageSkeleton />}>
        <Coupons />
      </Suspense>
    </>
  );
}

async function Coupons() {
  const d = await getCouponUsage();
  if (!d.connected) {
    return (
      <Panel>
        <p className="text-[15px]">Shopify isn&apos;t connected. Set SHOPIFY_STORE_DOMAIN and the app&apos;s SHOPIFY_CLIENT_ID and SHOPIFY_CLIENT_SECRET in Vercel, then redeploy.</p>
      </Panel>
    );
  }
  const orders = d.rows.flatMap((r) => r.orders);
  const used = d.rows.filter((r) => r.orders.length).length;
  const missing = orders.filter((o) => o.portal === "missing").length;
  const sync = d.lastSync?.result as { seen?: number; added?: number; credited?: number; ok?: boolean; error?: string } | undefined;
  return (
    <>
      <Panel className="mb-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl text-[15px]">
            <p className="font-semibold">Order sync</p>
            <p className="mt-1 text-muted-foreground">
              Pulls Shopify orders into the portal and credits experts, the same way the order webhook does. It runs every day for the last 3 days; run it here to catch up further back.
            </p>
            {d.lastSync ? (
              <p className="mt-2">
                Last run {dayMonthLong(d.lastSync.at)}
                {d.lastSync.actor === "system" ? " (daily job)" : ""}:{" "}
                {sync?.ok === false ? <span className="text-rose-ink">{sync.error}</span> : `${sync?.seen ?? 0} orders read, ${sync?.added ?? 0} new, ${sync?.credited ?? 0} credited.`}
              </p>
            ) : (
              <p className="mt-2 text-muted-foreground">Not run yet.</p>
            )}
          </div>
          <ShopifySync disabled={Boolean(d.error)} />
        </div>
      </Panel>

      {d.error ? (
        <Panel>
          <p className="rounded-xl bg-rose p-4 text-[15px] text-rose-ink">{d.error}</p>
        </Panel>
      ) : (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-3">
            <Stat label="Codes used" value={`${used} of ${d.rows.length}`} />
            <Stat label="Orders with an expert code" value={orders.length} sub={inr(orders.reduce((s, o) => s + o.value, 0))} />
            <Stat label="Not in the portal yet" value={missing} sub={missing ? "Run the sync to add them" : "All accounted for"} />
          </div>
          <div className="space-y-4">
            {d.rows.length === 0 ? <Panel><p className="text-muted-foreground">No expert has a code yet.</p></Panel> : null}
            {d.rows.map((r) => (
              <Panel key={`${r.expertId}-${r.code}`}>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[16px] font-semibold">{r.code}</span>
                    <Pill tone="neutral">{KIND[r.kind]}</Pill>
                    <Link href={`/admin/experts/${r.expertId}`} className="text-[15px] text-pine hover:underline">
                      {r.expertName || "(no name)"}
                    </Link>
                  </div>
                  <span className="text-[14px] text-muted-foreground">
                    {r.error ? <span className="text-rose-ink">{r.error}</span> : r.orders.length ? `${r.orders.length} order${r.orders.length === 1 ? "" : "s"}` : "Not used in the last 60 days"}
                  </span>
                </div>
                {r.orders.length ? (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[640px]">
                      <thead>
                        <tr className="border-b border-line">
                          <th className={th}>Order</th>
                          <th className={th}>Placed</th>
                          <th className={`${th} text-right`}>Subtotal</th>
                          <th className={th}>Payment</th>
                          <th className={th}>In the portal</th>
                          <th className={`${th} text-right`}>Commission</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {r.orders.map((o) => (
                          <tr key={o.storeOrderId}>
                            <td className={td}>
                              {o.name}
                              {o.cancelled ? <span className="ml-2 text-sm text-rose-ink">cancelled</span> : null}
                            </td>
                            <td className={td}>{dayMonth(o.placedAt)}</td>
                            <td className={`${td} text-right tabular`}>{inr(o.value)}</td>
                            <td className={td}>{o.status.replaceAll("_", " ").toLowerCase()}</td>
                            <td className={td}>
                              <Pill tone={PORTAL[o.portal].tone}>{PORTAL[o.portal].label}</Pill>
                            </td>
                            <td className={`${td} text-right tabular`}>{o.commission !== undefined ? inr(o.commission) : "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
              </Panel>
            ))}
          </div>
        </>
      )}
    </>
  );
}
