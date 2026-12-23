import { planSummary } from "@/lib/plan-text";
import type { Metadata } from "next";
import { Suspense } from "react";
import { ApplyPlan, PlanForm } from "@/components/admin/plan-form";
import { Commercials } from "@/components/commercials";
import Link from "next/link";
import { PageHeader, PageSkeleton, Panel, PanelHeader, Pill, td, th } from "@/components/kit";
import type { Profession } from "@/lib/domain/types";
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
      {(() => {
        const covered = new Set(plans.filter((p) => !p.customFor).flatMap((p) => p.categories));
        const missing = (Object.keys(PROFESSION_LABEL) as Profession[]).filter((k) => !covered.has(k));
        return missing.length ? (
          <p className="mb-5 rounded-xl bg-rose p-4 text-[15px] text-rose-ink">
            No plan covers {missing.map((k) => PROFESSION_LABEL[k]).join(", ")}. Experts in {missing.length === 1 ? "that profession" : "those professions"} see no commercials at signup until you tick {missing.length === 1 ? "it" : "them"} on a plan.
          </p>
        ) : null;
      })()}
      <h2 className="mb-3 text-[19px] font-semibold">Plans by profession</h2>
      <p className="mb-4 text-[15px] text-muted-foreground">New experts start on their profession&apos;s plan. Admins can adjust one expert&apos;s commercials from their page.</p>
      <div className="mb-10 grid gap-5 xl:grid-cols-2">
        {plans.filter((p) => !p.customFor).map((p) => (
          <div key={p.id} className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[17px] font-semibold">{p.name}</span>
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
            <Commercials plan={p} tds={tds} />
            {p.terms?.trim() ? (
              <details className="mt-3 rounded-xl border border-line bg-white/60 px-4 py-3 text-[15px]">
                <summary className="cursor-pointer font-medium">Plan terms · version {p.termsVersion ?? 1}</summary>
                <p className="mt-3 leading-relaxed whitespace-pre-line text-muted-foreground">{p.terms}</p>
              </details>
            ) : null}
          </div>
        ))}
      </div>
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
