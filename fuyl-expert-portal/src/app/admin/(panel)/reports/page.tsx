import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader, PageSkeleton, Panel, PanelHeader, td, th } from "@/components/kit";
import { inr, PROFESSION_LABEL } from "@/lib/format";
import { conversion, revenuePerLead, showRate } from "@/lib/reports";
import { getReports } from "@/server/admin-queries";

export const metadata: Metadata = { title: "Reports" };

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");

export default function ReportsPage() {
  return (
    <>
      <PageHeader title="Reports" eyebrow="The last 30 days: how each profession and expert performs, what to fix, and where FUYL should add supply." />
      <Suspense fallback={<PageSkeleton />}>
        <Reports />
      </Suspense>
    </>
  );
}

async function Reports() {
  const { rows, professions, recommendations, recommendationsSent } = await getReports();
  const flagged = rows.filter((r) => r.flags.length);
  return (
    <div className="space-y-6">
      <Panel>
        <PanelHeader title="Recommendations for FUYL" aside={`${recommendationsSent} product recommendations sent by experts`} />
        {recommendations.length ? (
          <ul className="list-disc space-y-2 pl-5 text-[15px]">
            {recommendations.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">Not enough activity yet to suggest anything.</p>
        )}
      </Panel>

      <Panel>
        <PanelHeader title="By profession" aside="Active = at least one attributed order in 30 days" />
        <div className="overflow-x-auto">
<table className="w-full min-w-[760px]">
          <thead>
            <tr className="border-b border-line">
              <th className={th}>Profession</th>
              <th className={`${th} text-right`}>Experts</th>
              <th className={`${th} text-right`}>Active</th>
              <th className={`${th} text-right`}>Leads</th>
              <th className={`${th} text-right`}>Completed</th>
              <th className={`${th} text-right`}>Converted</th>
              <th className={`${th} text-right`}>Orders</th>
              <th className={`${th} text-right`}>Revenue</th>
              <th className={`${th} text-right`}>Commission</th>
            </tr>
          </thead>
          <tbody>
            {professions.map((p) => (
              <tr key={p.profession} className="border-b border-line last:border-0">
                <td className={td}>{PROFESSION_LABEL[p.profession]}</td>
                <td className={`${td} text-right tabular`}>{p.experts}</td>
                <td className={`${td} text-right tabular`}>
                  {p.activeExperts} <span className="text-muted-foreground">({pct(p.activeExperts, p.experts)})</span>
                </td>
                <td className={`${td} text-right tabular`}>{p.assigned}</td>
                <td className={`${td} text-right tabular`}>{p.completed}</td>
                <td className={`${td} text-right tabular`}>
                  {p.converted} <span className="text-muted-foreground">({pct(p.converted, p.completed)})</span>
                </td>
                <td className={`${td} text-right tabular`}>{p.orders}</td>
                <td className={`${td} text-right tabular`}>{inr(p.revenue)}</td>
                <td className={`${td} text-right tabular`}>{inr(p.commission)}</td>
              </tr>
            ))}
          </tbody>
        </table>
</div>
      </Panel>

      <Panel>
        <PanelHeader title="Needs attention" aside={`${flagged.length} of ${rows.length} experts`} />
        {flagged.length === 0 ? (
          <p className="text-muted-foreground">Nothing flagged.</p>
        ) : (
          <div className="divide-y divide-line">
            {flagged.map((r) => (
              <div key={r.id} className="py-3">
                <Link href={`/admin/experts/${r.id}`} className="font-semibold text-forest hover:underline">
                  {r.name}
                </Link>
                <span className="ml-2 text-[14px] text-muted-foreground">{PROFESSION_LABEL[r.profession]}</span>
                <ul className="mt-1 space-y-1">
                  {r.flags.map((f) => (
                    <li key={f.text} className="text-[15px]">
                      <span className={f.level === "warn" ? "font-medium text-ember-ink" : "font-medium"}>{f.text}.</span> <span className="text-muted-foreground">{f.action}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Panel>

      <Panel>
        <PanelHeader title="Expert scorecard" />
        <div className="overflow-x-auto">
<table className="w-full min-w-[1100px]">
          <thead>
            <tr className="border-b border-line">
              <th className={th}>Expert</th>
              <th className={`${th} text-right`}>Leads</th>
              <th className={`${th} text-right`}>Avg confirm</th>
              <th className={`${th} text-right`}>Show rate</th>
              <th className={`${th} text-right`}>Recommended</th>
              <th className={`${th} text-right`}>Conversion</th>
              <th className={`${th} text-right`}>Orders</th>
              <th className={`${th} text-right`}>Revenue</th>
              <th className={`${th} text-right`}>Per lead</th>
              <th className={`${th} text-right`}>Open slots (7d)</th>
              <th className={`${th} text-right`}>Content</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-line last:border-0">
                <td className={td}>
                  <Link href={`/admin/experts/${r.id}`} className="text-forest hover:underline">
                    {r.name}
                  </Link>
                  <span className="block text-[13px] text-muted-foreground">{PROFESSION_LABEL[r.profession]}</span>
                </td>
                <td className={`${td} text-right tabular`}>{r.assigned}</td>
                <td className={`${td} text-right tabular`}>{r.avgConfirmHours === null ? "—" : `${r.avgConfirmHours} h`}</td>
                <td className={`${td} text-right tabular`}>{r.completed + r.noShow ? `${showRate(r)}%` : "—"}</td>
                <td className={`${td} text-right tabular`}>
                  {r.recommended}/{r.completed}
                </td>
                <td className={`${td} text-right tabular`}>{r.completed ? `${conversion(r)}%` : "—"}</td>
                <td className={`${td} text-right tabular`}>{r.orders}</td>
                <td className={`${td} text-right tabular`}>{inr(r.revenue)}</td>
                <td className={`${td} text-right tabular`}>{r.assigned ? inr(revenuePerLead(r)) : "—"}</td>
                <td className={`${td} text-right tabular`}>{r.consultationsOptIn ? r.openSlotsNext7 : "off"}</td>
                <td className={`${td} text-right tabular`}>{r.contentApproved}</td>
              </tr>
            ))}
          </tbody>
        </table>
</div>
      </Panel>
    </div>
  );
}
