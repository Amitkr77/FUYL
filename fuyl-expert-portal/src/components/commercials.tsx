import { planProducts } from "@/lib/commission";
import type { CommissionPlan } from "@/lib/domain/types";
import { inr } from "@/lib/format";
import { codeText, payoutText, rateText, repeatText, tdsShort } from "@/lib/plan-text";
import { productName } from "@/lib/products";

function Rows({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="divide-y divide-line text-[15px]">
      {rows.map(([k, v]) => (
        <div key={k} className="grid gap-1 px-5 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="font-medium break-words">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * The plan's commercials as the expert agrees to them: one block per
 * product, then the terms that apply to all products.
 */
export function Commercials({ plan, tds, code }: { plan: CommissionPlan; tds?: { percent: number; threshold: number }; code?: string }) {
  if (plan.note)
    return (
      <div className="rounded-xl bg-ember-wash p-5 text-[16px] text-ember-ink">
        <p className="font-semibold">{plan.name}</p>
        <p className="mt-1">{plan.note}</p>
      </div>
    );
  return (
    <div className="space-y-4">
      {planProducts(plan).map((t) => (
        <section key={t.product} className="rounded-xl border border-line bg-white/70">
          <h3 className="border-b border-line px-5 py-3.5 text-[16px] font-semibold">{productName(t.product)}</h3>
          <Rows
            rows={[
              ["Fee type", t.feeType === "flat" ? "Flat fee" : "% of the order value"],
              ["Your clients (code or link)", rateText(t, t.own)],
              ["FUYL Free Consultation leads", rateText(t, t.fuylLead)],
              ["Repeat orders", repeatText(t.repeat)],
              ["Discount code required to earn", codeText(t)],
            ]}
          />
        </section>
      ))}
      <section className="rounded-xl border border-line bg-white/70">
        <h3 className="border-b border-line px-5 py-3.5 text-[16px] font-semibold">For all products</h3>
        <Rows
          rows={[
            ["Client discount", `${plan.customerDiscountPercent}% off${code ? ` with ${code}` : " with your code"}`],
            ["Payout frequency", payoutText(plan)],
            ["Buffer", `${plan.holdDays} days after delivery (for returns)`],
            ...(tds ? [["TDS", tdsShort(tds)] as [string, string]] : []),
            ["Minimum payout", inr(plan.minPayout)],
          ]}
        />
      </section>
      <p className="text-sm text-muted-foreground">Commission is on the order value after discount, excluding GST and shipping. Products not listed don&apos;t earn commission.</p>
    </div>
  );
}
