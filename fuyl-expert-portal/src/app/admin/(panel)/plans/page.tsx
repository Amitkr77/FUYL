import { planSummary } from "@/lib/plan-text";
import type { Metadata } from "next";
import { Suspense } from "react";
import { PlanForm } from "@/components/admin/plan-form";
import { Commercials } from "@/components/commercials";
import { PageHeader, PageSkeleton, Panel, PanelHeader, Pill, td, th } from "@/components/kit";
import { dayMonthLong } from "@/lib/format";
import { STANDARD_PLAN_ID } from "@/lib/products";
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
  const standard = plans.find((p) => p.id === STANDARD_PLAN_ID);
  // Changes to one expert's terms are on their profile and in the audit log, not here.
  const standardHistory = history.filter((h) => h.planId === STANDARD_PLAN_ID);
  return (
    <>
      <PageHeader
        title="Commission plans"
        eyebrow="Each order's commission is fixed with the plan version in force when it came in, so editing a plan never changes money already earned."
      />
      {!superAdmin ? <p className="mb-4 rounded-xl bg-dusk p-4 text-[15px] text-dusk-ink">Only a super admin can change plans.</p> : null}
      <h2 className="mb-3 text-[19px] font-semibold">Standard commercials</h2>
      <p className="mb-4 max-w-3xl text-[15px] text-muted-foreground">
        Every new expert starts from these. They can propose different values, and you approve, send the application back, or change their commercials on their profile. Changing the standard doesn&apos;t change anyone already approved.
      </p>
      {standard ? (
        <div className="mb-10 max-w-3xl space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[17px] font-semibold">{standard.name}</span>
              <Pill tone="neutral">v{standard.version ?? 1}</Pill>
              <span className="text-[14px] text-muted-foreground">
                {standard.experts} expert{standard.experts === 1 ? "" : "s"} on it
              </span>
            </div>
            {superAdmin ? <PlanForm plan={standard} /> : null}
          </div>
          <Commercials plan={standard} tds={tds} />
        </div>
      ) : (
        <div className="mb-10 max-w-3xl rounded-xl bg-rose p-5 text-[15px] text-rose-ink">
          <p>There are no standard commercials yet, so new experts see no commercials at signup.</p>
          {superAdmin ? (
            <div className="mt-3">
              <PlanForm />
            </div>
          ) : null}
        </div>
      )}
      <Panel>
        <PanelHeader title="Change history" aside="Earlier versions, newest first" />
        {standardHistory.length === 0 ? (
          <p className="py-4 text-muted-foreground">The standard hasn&apos;t been edited yet.</p>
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
              {standardHistory.map((h) => (
                <tr key={h.id} className="border-b border-line last:border-0">
                  <td className={td}>{names.get(h.planId) ?? h.plan.name}</td>
                  <td className={td}>v{h.version}</td>
                  <td className={td}>
                    {planSummary(h.plan)}; {h.plan.customerDiscountPercent}% customer discount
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

