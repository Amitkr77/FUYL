import Link from "next/link";
import { ActionButton } from "@/components/admin/ActionButton";
import { Badge, Card, Empty, PageHeader, btn, fmtDate, inputCls } from "@/components/admin/ui";
import { requireAdminPage } from "@/lib/admin/auth";
import { completeDeletionAction, reportLinkAction } from "@/app/admin/std-actions";
import { contacts } from "@/std/admin";
import { RETENTION_MONTHS, runRetention } from "@/std/retention";

export const dynamic = "force-dynamic";
export const metadata = { title: "Contacts · Standard assessment" };

/** Panel 7: contacts, consents, latest report, marketing export and the deletion queue. Admins only. */
/** First, last and the pages around the current one, with gaps (null) between. */
function pageList(page: number, pages: number): (number | null)[] {
  const want = new Set([1, pages, page - 2, page - 1, page, page + 1, page + 2].filter((p) => p >= 1 && p <= pages));
  const sorted = [...want].sort((a, b) => a - b);
  const out: (number | null)[] = [];
  sorted.forEach((p, i) => {
    if (i && p - sorted[i - 1] > 1) out.push(null);
    out.push(p);
  });
  return out;
}

export default async function ContactsPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; view?: string }> }) {
  await requireAdminPage(["admin"]);
  const sp = await searchParams;
  const deletions = sp.view === "deletions";
  const data = await contacts({ q: sp.q?.trim().slice(0, 100), page: Number(sp.page) || 1, deletions });
  const pages = Math.max(1, Math.ceil(data.count / 50));
  const due = await runRetention({ dryRun: true });

  return (
    <>
      <PageHeader
        title={deletions ? "Deletion requests" : "Contacts"}
        description={
          deletions
            ? "People who asked us to delete their data. The promise is 30 days: complete each request before its due date."
            : "Everyone who submitted the standard assessment. Only marketing-consented contacts may be exported or messaged with offers."
        }
        actions={
          <>
            <Link href="/admin/standard" className={btn("ghost")}>
              ← Dashboard
            </Link>
            <Link href={deletions ? "/admin/standard/contacts" : "/admin/standard/contacts?view=deletions"} className={btn("secondary")}>
              {deletions ? "All contacts" : "Deletion requests"}
            </Link>
            <a href="/admin/standard-export" className={btn("primary")}>
              Export marketing-consented (CSV)
            </a>
          </>
        }
      />
      <p className="mb-4 rounded-lg border border-line/60 bg-white/60 px-4 py-3 text-xs text-muted">
        <span className="font-medium text-forest">Retention (automatic, daily):</span> for people without marketing consent, answers and
        reports are deleted {RETENTION_MONTHS} months after each assessment, and the contact is anonymised once nothing is left; anonymous
        counts stay on the dashboard. Due at the next run: {due.assessments} assessment{due.assessments === 1 ? "" : "s"}, {due.contacts}{" "}
        contact{due.contacts === 1 ? "" : "s"}.
        {due.reviewDue > 0 && ` Marketing contacts with no activity for 3+ years, to review: ${due.reviewDue}.`}
      </p>
      {!deletions && (
        <form className="mb-4 flex gap-2" method="get">
          <input name="q" defaultValue={sp.q ?? ""} placeholder="Search name, number or email" className={`${inputCls} max-w-sm`} />
          <button className={btn("secondary")}>Search</button>
        </form>
      )}
      <Card>
        {data.rows.length === 0 ? (
          <Empty>{deletions ? "No deletion requests." : "No contacts yet."}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="text-xs text-muted">
                <tr className="border-b border-line/60">
                  <th className="py-2 pr-3 font-medium">Name</th>
                  <th className="py-2 pr-3 font-medium">WhatsApp</th>
                  <th className="py-2 pr-3 font-medium">Email</th>
                  <th className="py-2 pr-3 font-medium">Consents</th>
                  <th className="py-2 pr-3 font-medium">Reports</th>
                  <th className="py-2 pr-3 font-medium">Last seen</th>
                  <th className="py-2 font-medium">{deletions ? "Deletion" : "Latest report"}</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((c) => {
                  const due = c.deletion?.dueAt ? new Date(c.deletion.dueAt) : null;
                  const overdue = c.overdue;
                  return (
                    <tr key={c.id} className="border-b border-line/40 align-top last:border-0">
                      <td className="py-2.5 pr-3 text-forest">{c.name}</td>
                      <td className="py-2.5 pr-3 font-mono text-xs">{c.phone}</td>
                      <td className="py-2.5 pr-3">{c.email}</td>
                      <td className="py-2.5 pr-3">
                        <div className="flex flex-col items-start gap-1">
                          <span title={c.consent.report ? `Notice ${c.consent.report.notice} · ${fmtDate(c.consent.report.at as Date)}` : "No consent record"}>
                            {c.consent.report?.given ? <Badge tone="good">Report</Badge> : <Badge tone="warn">Report: no record</Badge>}
                          </span>
                          <span
                            title={
                              c.consent.marketing
                                ? `${c.consent.marketing.given ? "Given" : "Withdrawn"} ${fmtDate(c.consent.marketing.at as Date)} · ${c.consent.marketing.source.replace(/_/g, " ")} · notice ${c.consent.marketing.notice}`
                                : "Not asked or not given"
                            }
                          >
                            {c.marketing ? (
                              <Badge tone="info">Marketing</Badge>
                            ) : c.consent.marketing && !c.consent.marketing.given ? (
                              <Badge>
                                Withdrawn{" "}
                                {new Date(c.consent.marketing.at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })}
                              </Badge>
                            ) : (
                              <Badge>No marketing</Badge>
                            )}
                          </span>
                          {c.consent.report && <span className="text-[11px] text-muted">Notice {c.consent.report.notice}</span>}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 tabular-nums">
                        {c.assessments}
                        {c.wellness !== undefined && <span className="text-xs text-muted"> · score {c.wellness}</span>}
                      </td>
                      <td className="py-2.5 pr-3 text-xs text-muted">{fmtDate(c.lastSeen as Date)}</td>
                      <td className="py-2.5">
                        {deletions ? (
                          c.deletion?.doneAt ? (
                            <Badge tone="good">Done {fmtDate(c.deletion.doneAt as Date)}</Badge>
                          ) : (
                            <div className="flex flex-col gap-1">
                              <span className="text-xs">
                                Asked {fmtDate(c.deletion?.requestedAt as Date)} · due{" "}
                                <span className={overdue ? "font-semibold text-[#a3301e]" : ""}>{fmtDate(due)}</span>
                              </span>
                              <ActionButton
                                action={completeDeletionAction.bind(null, c.id)}
                                label="Delete now"
                                variant="danger"
                                size="sm"
                                confirmText={`Permanently delete ${c.name}'s answers, reports and contact details?`}
                                successText="Deleted."
                              />
                            </div>
                          )
                        ) : c.reportId ? (
                          <ActionButton action={reportLinkAction.bind(null, c.reportId)} label="Get report link" size="sm" successText="{url}" />
                        ) : (
                          <span className="text-xs text-muted">–</span>
                        )}
                        {!deletions && c.deletion?.requestedAt && !c.deletion?.doneAt && (
                          <div className="mt-1">
                            <Badge tone="warn">Deletion requested</Badge>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {pages > 1 && (
          <nav className="mt-4 flex flex-wrap items-center gap-2 text-sm" aria-label="Pages">
            {pageList(data.page, pages).map((p, i) =>
              p === null ? (
                <span key={`gap-${i}`} className="px-1 text-muted">
                  …
                </span>
              ) : (
                <Link
                  key={p}
                  href={`/admin/standard/contacts?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), ...(deletions ? { view: "deletions" } : {}), page: String(p) })}`}
                  aria-current={p === data.page ? "page" : undefined}
                  className={`rounded-full px-3 py-1 ${p === data.page ? "bg-forest text-white" : "border border-line bg-white"}`}
                >
                  {p}
                </Link>
              ),
            )}
            <span className="ml-2 text-xs text-muted">
              Page {data.page} of {pages} · {data.count.toLocaleString("en-IN")} contacts
            </span>
          </nav>
        )}
      </Card>
    </>
  );
}
