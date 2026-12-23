import { planSummary } from "@/lib/plan-text";
import type { Metadata } from "next";
import { Suspense } from "react";
import { PlanForm } from "@/components/admin/plan-form";
import { Commercials } from "@/components/commercials";
import Link from "next/link";
import { PageHeader, PageSkeleton, Panel, PanelHeader, Pill, td, th } from "@/components/kit";
import type { CommissionPlan } from "@/lib/domain/types";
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
  const earlier = plans.filter((p) => p.id !== STANDARD_PLAN_ID && !p.customFor);
  return (
    <>
      <PageHeader
        title="Commission plans"
        eyebrow="Each order's commission is fixed with the plan version in force when it came in, so editing a plan never changes money already earned."
      />
      {!superAdmin ? <p className="mb-4 rounded-xl bg-dusk p-4 text-[15px] text-dusk-ink">Only a super admin can change plans.</p> : null}
      <h2 className="mb-3 text-[19px] font-semibold">Standard commercials</h2>
      <p className="mb-4 max-w-3xl text-[15px] text-muted-foreground">
        Every new expert, in any profession, starts from these. They can change any value to propose their own, and you approve it or send the application back. Changing the standard doesn&apos;t change anyone already approved.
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
          <PlanTermsDetails plan={standard} />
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
      {plans.some((p) => p.customFor) ? (
        <>
          <h2 className="mb-3 text-[19px] font-semibold">Adjusted for one expert</h2>
          <Panel className="mb-8">
            <ul className="divide-y divide-line">
              {plans
                .filter((p) => p.customFor)
                .map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-[15px]">
                    <span className="min-w-0">
                      <Link href={`/admin/experts/${p.customFor}`} className="font-medium text-pine hover:underline">
                        {p.ownerName ?? p.name}
                      </Link>
                      <span className="block text-muted-foreground">{planSummary(p)}; {p.customerDiscountPercent}% client discount</span>
                    </span>
                    <Pill tone="neutral">v{p.version ?? 1}</Pill>
                  </li>
                ))}
            </ul>
          </Panel>
        </>
      ) : null}
      {earlier.length ? (
        <>
          <h2 className="mb-3 text-[19px] font-semibold">Earlier plans</h2>
          <p className="mb-4 max-w-3xl text-[15px] text-muted-foreground">From before the standard commercials. Experts already on them keep them; new experts never start on them.</p>
          <div className="mb-10 grid gap-5 xl:grid-cols-2">
            {earlier.map((p) => (
              <div key={p.id} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[17px] font-semibold">{p.name}</span>
                    <Pill tone="neutral">v{p.version ?? 1}</Pill>
                    <span className="text-[14px] text-muted-foreground">
                      {p.experts} expert{p.experts === 1 ? "" : "s"}
                    </span>
                  </div>
                  {superAdmin && p.experts ? <PlanForm plan={p} /> : null}
                </div>
                <Commercials plan={p} tds={tds} />
                <PlanTermsDetails plan={p} />
              </div>
            ))}
          </div>
        </>
      ) : null}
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
                    {planSummary(h.plan)}; {h.plan.customerDiscountPercent}% client discount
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

function PlanTermsDetails({ plan }: { plan: Pick<CommissionPlan, "terms" | "termsVersion"> }) {
  if (!plan.terms?.trim()) return null;
  return (
    <details className="mt-3 rounded-xl border border-line bg-white/60 px-4 py-3 text-[15px]">
      <summary className="cursor-pointer font-medium">Plan terms · version {plan.termsVersion ?? 1}</summary>
      <p className="mt-3 leading-relaxed whitespace-pre-line text-muted-foreground">{plan.terms}</p>
    </details>
  );
}
