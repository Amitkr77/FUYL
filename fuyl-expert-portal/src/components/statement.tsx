import { Panel, Pill, td, th } from "@/components/kit";
import { dayMonthLong, inr, monthYear } from "@/lib/format";
import type { Statement } from "@/server/payouts";

/** A payout statement: order lines, clawbacks, TDS and payment reference. Shared by the expert and admin views. */
export function StatementView({ s }: { s: Statement }) {
  const p = s.payout;
  return (
    <div className="space-y-6 print:space-y-4">
      <Panel>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[14px] text-muted-foreground">Commission statement</p>
            <p className="text-[24px] font-semibold">{monthYear(`${p.period}-01T12:00:00+05:30`)}</p>
            <p className="mt-1 text-[15px]">
              {s.expert.name}
              {s.expert.code ? ` · code ${s.expert.code}` : ""}
            </p>
            <p className="text-[14px] text-muted-foreground">
              {s.expert.panLast4 ? `PAN ending ${s.expert.panLast4}` : "PAN not on file"}
              {s.expert.gstin ? ` · GSTIN ${s.expert.gstin}` : ""}
            </p>
            {s.expert.billingAddress ? <p className="text-[14px] text-muted-foreground">{s.expert.billingAddress}</p> : null}
          </div>
          <div className="text-right">
            <Pill tone={p.status === "paid" ? "solid" : p.status === "failed" ? "danger" : p.status === "approved" ? "approved" : "pending"}>
              {p.status === "paid" ? "Paid" : p.status === "failed" ? "Payment failed" : p.status === "approved" ? "Approved" : "Being prepared"}
            </Pill>
            {p.paidAt ? <p className="mt-2 text-[14px]">Paid {dayMonthLong(p.paidAt)}</p> : null}
            {p.utr ? <p className="font-mono text-[14px]">UTR {p.utr}</p> : null}
            {p.payoutLabel ? <p className="text-[14px] text-muted-foreground">To {p.payoutLabel}</p> : null}
            {p.failureReason ? <p className="text-[14px] text-rose-ink">{p.failureReason}</p> : null}
          </div>
        </div>
      </Panel>

      <Panel>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px]">
            <thead>
              <tr className="border-b border-line">
                <th className={th}>Date</th>
                <th className={th}>Order</th>
                <th className={th}>Customer</th>
                <th className={th}>Product</th>
                <th className={`${th} text-right`}>Order value</th>
                <th className={`${th} text-right`}>Commission</th>
              </tr>
            </thead>
            <tbody>
              {s.lines.map((l) => (
                <tr key={l.id} className="border-b border-line last:border-0">
                  <td className={td}>{l.date}</td>
                  <td className={`${td} font-mono text-[14px]`}>{l.storeOrderId}</td>
                  <td className={td}>{l.customer}</td>
                  <td className={td}>
                    {l.product}
                    {l.clawback ? <span className="block text-[13px] text-rose-ink">Returned after an earlier payout: deducted</span> : null}
                  </td>
                  <td className={`${td} text-right tabular`}>{inr(l.grossValue ?? l.netValue)}</td>
                  <td className={`${td} text-right tabular ${l.commission < 0 ? "text-rose-ink" : ""}`}>{l.commission < 0 ? `−${inr(-l.commission)}` : inr(l.commission)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-line">
                <td className={`${td} font-semibold`} colSpan={5}>
                  Commission
                </td>
                <td className={`${td} text-right font-semibold tabular`}>{inr(p.gross)}</td>
              </tr>
              <tr>
                <td className={td} colSpan={5}>
                  TDS deducted (section 194H)
                </td>
                <td className={`${td} text-right tabular`}>−{inr(p.tds)}</td>
              </tr>
              <tr className="bg-sand">
                <td className={`${td} text-[17px] font-semibold`} colSpan={5}>
                  {p.status === "paid" ? "Paid to you" : "Net payable"}
                </td>
                <td className={`${td} text-right text-[17px] font-semibold tabular`}>{inr(p.net)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Panel>
      <p className="text-[13px] text-muted-foreground">
        % commission is worked out on the product price before any discount (the price includes GST and shipping); flat fees are per unit. TDS is deposited against your PAN and shows in Form 26AS. Keep this statement for your
        records.
      </p>
    </div>
  );
}
