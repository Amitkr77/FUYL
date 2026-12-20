import Link from "next/link";
import { ActionButton } from "@/components/admin/ActionButton";
import { CompanyForm } from "@/components/admin/CompanyForm";
import { Badge, Card, Empty, PageHeader, btn } from "@/components/admin/ui";
import { requireAdminPage } from "@/lib/admin/auth";
import { hrLinkAction, toggleHrAction } from "@/app/admin/std-actions";
import { StdFilterForm } from "@/components/admin/StdFilterForm";
import { HR_MIN_COMPLETIONS, companies, filterOptions, parseFilters } from "@/std/admin";

export const dynamic = "force-dynamic";
export const metadata = { title: "Companies · Standard assessment" };

/** Panel 8: one row per company code, with its private HR page link. */
export default async function CompaniesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const admin = await requireAdminPage(["admin"]);
  const sp = await searchParams;
  // Same filters as the dashboard; with no date chosen, all time.
  const f = { ...parseFilters(sp), allTime: !sp.days && !sp.from && !sp.to };
  const [rows, opts] = await Promise.all([companies(f), filterOptions()]);
  const isAdmin = admin.role === "admin";
  return (
    <>
      <PageHeader
        title="Companies"
        description={`B2B pilots. Share the quiz as /assessment?c=CODE. A company's HR page shows group totals only, once ${HR_MIN_COMPLETIONS} or more people have completed it.`}
        actions={
          <Link href="/admin/standard" className={btn("ghost")}>
            ← Dashboard
          </Link>
        }
      />
      <StdFilterForm f={f} sp={sp} opts={opts} path="/admin/standard/companies" allTime />
      {isAdmin && (
        <Card title="Add or update a company" className="mb-6">
          <CompanyForm />
        </Card>
      )}
      <Card>
        {rows.length === 0 ? (
          <Empty>No companies yet.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="text-xs text-muted">
                <tr className="border-b border-line/60">
                  <th className="py-2 pr-3 font-medium">Company</th>
                  <th className="py-2 pr-3 text-right font-medium">Started</th>
                  <th className="py-2 pr-3 text-right font-medium">Completed</th>
                  <th className="py-2 pr-3 text-right font-medium">Avg score</th>
                  <th className="py-2 pr-3 font-medium">Top priorities</th>
                  <th className="py-2 font-medium">HR page</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.code} className="border-b border-line/40 align-top last:border-0">
                    <td className="py-2.5 pr-3">
                      <span className="font-mono text-xs">{c.code}</span> <span className="text-forest">{c.name}</span>
                    </td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{c.started}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">
                      {c.completed}
                      {c.started > 0 && <span className="text-xs text-muted"> ({Math.round((c.completed / c.started) * 100)}%)</span>}
                    </td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{c.avg ?? "–"}</td>
                    <td className="py-2.5 pr-3 text-xs">{c.top.map((t) => `${t.label} (${t.n})`).join(", ") || "–"}</td>
                    <td className="py-2.5">
                      {!c.registered ? (
                        <span className="text-xs text-muted">Register the code to enable</span>
                      ) : (
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center gap-2">
                            {c.hasLink ? c.hrEnabled ? <Badge tone="good">Link on</Badge> : <Badge tone="warn">Link off</Badge> : <Badge>No link yet</Badge>}
                            {c.completed < HR_MIN_COMPLETIONS && <span className="text-[11px] text-muted">needs {HR_MIN_COMPLETIONS - c.completed} more</span>}
                          </div>
                          {isAdmin && (
                            <div className="flex flex-wrap gap-2">
                              <ActionButton
                                action={hrLinkAction.bind(null, c.code)}
                                label={c.hasLink ? "New link" : "Create link"}
                                size="sm"
                                confirmText={c.hasLink ? "Create a new HR link? The current link will stop working." : undefined}
                                successText="Copy this link now (it's shown once): {url}"
                              />
                              {c.hasLink && (
                                <ActionButton action={toggleHrAction.bind(null, c.code, !c.hrEnabled)} label={c.hrEnabled ? "Switch off" : "Switch on"} size="sm" variant="ghost" />
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
