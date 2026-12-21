import type { Metadata } from "next";
import { Suspense } from "react";
import { ApplyPlan, PlanForm } from "@/components/admin/plan-form";
import { PlanCard } from "@/components/join/steps";
import { PageHeader, PageSkeleton, Panel, PanelHeader, Pill, td, th } from "@/components/kit";
import { dayMonthLong, PROFESSION_LABEL } from "@/lib/format";
import { getPlans } from "@/server/admin-queries";

export const metadata: Metadata = { title: "Commission plans" };

export default function PlansPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Plans />
    </Suspense>
  );
}

async function Plans() {
  const { admin, plans, history, tds } = await getPlans();
  const superAdmin = admin.role === "super_admin";
  const names = new Map(plans.map((p) => [p.id, p.name]));
  return (
    <>
      <PageHeader
        title="Commission plans"
        eyebrow="Each order's commission is fixed with the plan version in force when it came in, so editing a plan never changes money already earned."
        actions={superAdmin ? <PlanForm /> : null}
      />
      {!superAdmin ? <p className="mb-4 rounded-xl bg-dusk p-4 text-[15px] text-dusk-ink">Only a super admin can change plans.</p> : null}
      <div className="mb-8 grid gap-5 xl:grid-cols-2">
        {plans.map((p) => (
          <div key={p.id} className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Pill tone="neutral">v{p.version ?? 1}</Pill>
                <span className="text-[14px] text-muted-foreground">
                  {p.experts} expert{p.experts === 1 ? "" : "s"}
                  {p.categories.length ? ` · default for ${p.categories.map((c) => PROFESSION_LABEL[c]).join(", ")}` : ""}
                </span>
              </div>
              {superAdmin ? (
                <div className="flex gap-2">
                  {p.categories.length ? <ApplyPlan id={p.id} name={p.name} /> : null}
                  <PlanForm plan={p} />
                </div>
              ) : null}
            </div>
            <PlanCard plan={p} tds={tds} />
            {p.terms?.trim() ? (
              <details className="mt-3 rounded-xl border border-line bg-white/60 px-4 py-3 text-[15px]">
                <summary className="cursor-pointer font-medium">Plan terms · version {p.termsVersion ?? 1}</summary>
                <p className="mt-3 leading-relaxed whitespace-pre-line text-muted-foreground">{p.terms}</p>
              </details>
            ) : null}
          </div>
        ))}
      </div>
      <Panel>
        <PanelHeader title="Change history" aside="Earlier versions, newest first" />
        {history.length === 0 ? (
          <p className="py-4 text-muted-foreground">No plan has been edited yet.</p>
        ) : (
          <div className="overflow-x-auto">
<table className="w-full min-w-[640px]">
            <thead>
              <tr className="border-b border-line">
                <th className={th}>Plan</th>
                <th className={th}>Replaced version</th>
                <th className={th}>Rates then</th>
                <th className={th}>Changed</th>
              </tr>
            </thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.id} className="border-b border-line last:border-0">
                  <td className={td}>{names.get(h.planId) ?? h.plan.name}</td>
                  <td className={td}>v{h.version}</td>
                  <td className={td}>
                    {h.plan.flatFee ? `₹${h.plan.flatFee} + ` : ""}
                    {h.plan.ownPercent}% own · {h.plan.fuylLeadPercent}% FUYL leads · {h.plan.customerDiscountPercent}% discount
                  </td>
                  <td className={td}>{dayMonthLong(h.changedAt)}</td>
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
