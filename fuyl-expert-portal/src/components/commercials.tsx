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

const repeatShort = (t: ReturnType<typeof planProducts>[number]) =>
  t.repeat.kind === "first_only" ? "First order only" : t.repeat.kind === "none_after" ? `For ${t.repeat.months} month${t.repeat.months === 1 ? "" : "s"}` : t.repeat.kind === "reduced" ? `${t.repeat.percent}% on repeats` : "Every order";

/**
 * The same commercials, compact: one row per product, then the shared terms
 * as small tiles. Used where the expert reads them before accepting.
 */
export function CommissionTable({ plan, tds }: { plan: CommissionPlan; tds?: { percent: number; threshold: number } }) {
  const products = planProducts(plan);
  const shared: [string, string][] = [
    ["Client discount", `${plan.customerDiscountPercent}% off with your code`],
    ["Paid", payoutText(plan)],
    ["Buffer", `${plan.holdDays} days after delivery`],
    ["Minimum payout", inr(plan.minPayout)],
    ...(tds ? [["TDS", tds.percent ? `${tds.percent}% above ${inr(tds.threshold)} a year` : "None"] as [string, string]] : []),
  ];
  return (
    <div className="space-y-4">
      {plan.note ? <p className="rounded-xl bg-ember-wash p-4 text-[15px] text-ember-ink">{plan.note}</p> : null}
      {products.length ? (
        <>
          <div className="hidden overflow-hidden rounded-xl border border-line bg-white/80 sm:block">
            <table className="w-full text-left text-[15px]">
              <thead className="bg-muted/60 text-[14px] text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Product</th>
                  <th className="px-4 py-3 font-medium">Your clients</th>
                  <th className="px-4 py-3 font-medium">FUYL leads</th>
                  <th className="px-4 py-3 font-medium">Repeat orders</th>
                  <th className="px-4 py-3 font-medium">Code needed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {products.map((t) => (
                  <tr key={t.product}>
                    <th scope="row" className="px-4 py-3.5 font-semibold">{productName(t.product)}</th>
                    <td className="px-4 py-3.5 text-[16px] font-semibold text-pine">{rateText(t, t.own)}</td>
                    <td className="px-4 py-3.5">{rateText(t, t.fuylLead)}</td>
                    <td className="px-4 py-3.5">{repeatShort(t)}</td>
                    <td className="px-4 py-3.5">{t.codeRequired ? "Yes" : "No"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="space-y-3 sm:hidden">
            {products.map((t) => (
              <section key={t.product} className="rounded-xl border border-line bg-white/80 p-4">
                <h4 className="font-semibold">{productName(t.product)}</h4>
                <p className="mt-1 text-[17px] font-semibold text-pine">{rateText(t, t.own)}</p>
                <p className="text-sm text-muted-foreground">on your own clients</p>
                <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-[14px]">
                  <dt className="text-muted-foreground">FUYL leads</dt>
                  <dd>{rateText(t, t.fuylLead)}</dd>
                  <dt className="text-muted-foreground">Repeat orders</dt>
                  <dd>{repeatShort(t)}</dd>
                  <dt className="text-muted-foreground">Code needed</dt>
                  <dd>{t.codeRequired ? "Yes" : "No"}</dd>
                </dl>
              </section>
            ))}
          </div>
        </>
      ) : null}
      <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
        {shared.map(([k, v]) => (
          <div key={k} className="rounded-xl bg-muted/60 px-4 py-3">
            <dt className="text-[13px] text-muted-foreground">{k}</dt>
            <dd className="mt-0.5 text-[15px] font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-muted-foreground">
        &ldquo;Your clients&rdquo; are orders through your code or link; &ldquo;FUYL leads&rdquo; come from Free Consultations FUYL assigns you. Commission is on the order value after discount, excluding GST and shipping.
      </p>
    </div>
  );
}
