import Link from "next/link";
import { Badge, Card, Empty, PageHeader, Stat, btn, inputCls } from "@/components/admin/ui";
import { requireAdminPage } from "@/lib/admin/auth";
import { dashboard, filterOptions, parseFilters } from "@/std/admin";
import { AGE_OPTIONS } from "@/std/questions";
import { DISCOUNT } from "@/std/rules";

export const dynamic = "force-dynamic";
export const metadata = { title: "Standard assessment" };

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);

function Bars({ rows, total, limit = 12 }: { rows: { key: string; label: string; n: number }[]; total: number; limit?: number }) {
  if (!rows.length) return <Empty>Nothing yet.</Empty>;
  const max = Math.max(...rows.map((r) => r.n));
  return (
    <ul className="space-y-1.5 text-sm">
      {rows.slice(0, limit).map((r) => (
        <li key={r.key} className="grid grid-cols-[minmax(5rem,1fr)_minmax(2.5rem,7rem)_3.75rem] items-center gap-3">
          <span className="truncate text-forest" title={r.label}>
            {r.label}
          </span>
          <span className="h-2 rounded-full bg-cream">
            <span className="block h-2 rounded-full bg-teal" style={{ width: `${(r.n / max) * 100}%` }} />
          </span>
          <span className="text-right tabular-nums text-muted">
            {r.n} <span className="text-[11px]">({pct(r.n, total)}%)</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

type Cross = { groups: { key: string; label: string; n: number }[]; rows: { key: string; label: string; area: string; cells: number[] }[] };

/** Concerns x groups: each cell is the share of that group who picked the concern. Small groups are faded. */
function CrossTable({ data, minGroup = 5 }: { data: Cross; minGroup?: number }) {
  if (!data.rows.length || !data.groups.length) return <Empty>Nothing yet.</Empty>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-muted">
          <tr className="border-b border-line/60">
            <th className="py-2 pr-3 font-medium">Concern</th>
            {data.groups.map((g) => (
              <th key={g.key} className={`whitespace-nowrap px-2 py-2 text-right font-medium ${g.n < minGroup ? "opacity-50" : ""}`}>
                {g.label}
                <span className="block text-[11px] font-normal">{g.n} people</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.rows.map((r) => (
            <tr key={r.key} className="border-b border-line/30 last:border-0">
              <td className="py-1.5 pr-3">
                <span className="text-forest">{r.label}</span>
                <span className="block text-[11px] text-muted">{r.area}</span>
              </td>
              {r.cells.map((n, i) => {
                const g = data.groups[i];
                const share = pct(n, g.n);
                return (
                  <td
                    key={g.key}
                    className={`px-2 py-1.5 text-right tabular-nums ${g.n < minGroup ? "opacity-50" : ""}`}
                    style={{ backgroundColor: n ? `rgba(85, 132, 118, ${Math.min(0.45, share / 160)})` : undefined }}
                    title={`${n} of ${g.n}`}
                  >
                    {n ? `${share}%` : "–"}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-[11px] text-muted">
        Share of each group who picked the concern. Groups under {minGroup} people are faded: too few to read much into.
      </p>
    </div>
  );
}

export default async function StandardDashboard({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const f = parseFilters(sp);
  const [d, opts] = await Promise.all([dashboard(f), filterOptions()]);
  const q = d.quality;
  const failRate = pct(q.withFailure, q.reports);
  const sel = (name: string, value: string | undefined, options: { v: string; l: string }[], all = "All") => (
    <label className="text-xs text-muted">
      {name}
      <select name={name.toLowerCase()} defaultValue={value ?? ""} className={`${inputCls} mt-1 h-9 py-0`}>
        <option value="">{all}</option>
        {options.map((o) => (
          <option key={o.v} value={o.v}>
            {o.l}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <>
      <PageHeader
        title="Standard assessment"
        description="Funnel, demand, audience, scores, report quality and delivery. Every filter applies to every panel; figures update on each page load."
        actions={
          <>
            <Link href="/admin/standard/contacts" className={btn("secondary")}>
              Contacts
            </Link>
            <Link href="/admin/standard/companies" className={btn("secondary")}>
              Companies
            </Link>
          </>
        }
      />

      <form className="mb-6 grid gap-3 rounded-2xl border border-line/60 bg-white p-4 sm:grid-cols-3 lg:grid-cols-6" method="get">
        <label className="text-xs text-muted">
          Days
          <select name="days" defaultValue={String(f.days)} className={`${inputCls} mt-1 h-9 py-0`}>
            {[7, 30, 90, 365].map((n) => (
              <option key={n} value={n}>
                Last {n} days
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-muted">
          From (custom)
          <input type="date" name="from" defaultValue={sp.from ?? ""} className={`${inputCls} mt-1 h-9 py-0`} />
        </label>
        <label className="text-xs text-muted">
          To (custom)
          <input type="date" name="to" defaultValue={sp.to ?? ""} className={`${inputCls} mt-1 h-9 py-0`} />
        </label>
        {sel("Source", f.source, opts.sources.map((s) => ({ v: s, l: s })))}
        {sel("Campaign", f.campaign, opts.campaigns.map((s) => ({ v: s, l: s })))}
        {sel("Company", f.company, [{ v: "none", l: "No company (public)" }, ...opts.companies.map((c) => ({ v: c.code, l: `${c.code} · ${c.name}` }))])}
        {sel("Age", f.age, AGE_OPTIONS.filter((o) => o.id !== "u18").map((o) => ({ v: o.id, l: o.label })))}
        {sel("Gender", f.gender, [
          { v: "female", l: "Female" },
          { v: "male", l: "Male" },
          { v: "na", l: "Prefer not to say" },
        ])}
        {sel("Rules", f.rules ? String(f.rules) : undefined, opts.rules.map((v) => ({ v: String(v), l: `Rules v${v}` })), "All versions")}
        {sel("Prompt", f.prompt ? String(f.prompt) : undefined, opts.prompts.map((v) => ({ v: String(v), l: `Prompt v${v}` })), "All versions")}
        <div className="flex items-end gap-2 lg:col-span-2">
          <button className={btn("primary", "sm")}>Apply</button>
          <Link href="/admin/standard" className={btn("ghost", "sm")}>
            Reset
          </Link>
        </div>
      </form>

      {/* 1. Funnel */}
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">1 · Funnel</h2>
      <div className="mb-4 grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Quiz started" value={d.funnel.started} hint={d.funnel.under18 ? `${d.funnel.under18} under 18` : undefined} />
        <Stat label="Reached contact form" value={d.funnel.contactView} hint={`${pct(d.funnel.contactView, d.funnel.started)}% of starts`} />
        <Stat label="Submitted" value={d.funnel.submitted} hint={`${pct(d.funnel.submitted, d.funnel.contactView)}% of the contact form`} />
        <Stat label="Report viewed" value={d.funnel.viewed} hint={`${pct(d.funnel.viewed, d.funnel.submitted)}% of reports`} />
        <Stat label="Clicked to shop" value={d.funnel.shopClicked} hint={`${pct(d.funnel.shopClicked, d.funnel.submitted)}% of reports · ${d.funnel.shopClicks} clicks`} />
        <Stat label="Purchases" value="Shopify" hint={`Orders with code ${DISCOUNT.code}`} />
      </div>
      <Card title="Screen by screen (people who reached each screen)" className="mb-8">
        {d.funnel.screens.length ? (
          <ul className="space-y-1 text-sm">
            {d.funnel.screens.map((s, i) => {
              const prev = i ? d.funnel.screens[i - 1].n : d.funnel.started;
              const drop = prev ? Math.max(0, pct(prev - s.n, prev)) : 0;
              return (
                <li key={s.id} className="grid grid-cols-[minmax(0,1fr)_4rem_6rem] gap-3">
                  <span className="truncate text-forest" title={s.label}>
                    {s.label}
                  </span>
                  <span className="text-right tabular-nums">{s.n}</span>
                  <span className="text-right">{drop >= 10 ? <Badge tone="warn">−{drop}%</Badge> : <span className="text-xs text-muted">{drop ? `−${drop}%` : "–"}</span>}</span>
                </li>
              );
            })}
          </ul>
        ) : (
          <Empty>No quiz activity in this period.</Empty>
        )}
      </Card>

      {/* 2. Demand */}
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">2 · Demand · {d.total} completed</h2>
      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Card title="All priority areas picked">
          <Bars rows={d.demand.areas} total={d.total} limit={20} />
        </Card>
        <Card title="Top-3 priorities">
          <Bars rows={d.demand.top} total={d.total} limit={20} />
        </Card>
      </div>
      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        {d.demand.concerns.map((a) => (
          <Card key={a.area} title={`${a.name} · concerns`}>
            <Bars rows={a.rows} total={a.n} />
          </Card>
        ))}
      </div>
      <div className="mb-8 grid gap-4 lg:grid-cols-2">
        <Card title="Supplements already taken">
          <Bars rows={d.demand.supplements} total={d.total} limit={20} />
        </Card>
        <Card title="“Something else” entries">
          {d.demand.somethingElse.length ? (
            <ul className="space-y-1 text-sm text-forest">
              {d.demand.somethingElse.map((s, i) => (
                <li key={i}>“{s.text}”</li>
              ))}
            </ul>
          ) : (
            <Empty>None yet.</Empty>
          )}
        </Card>
      </div>

      {/* Cross-views for pitching */}
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">Cross-views for pitching</h2>
      <div className="mb-8 grid gap-4">
        <Card title="Concerns by age band and gender">
          <CrossTable data={d.cross.ageGender} />
        </Card>
        <Card title="Concerns among people already taking a multivitamin or protein">
          <CrossTable data={d.cross.supplements} />
        </Card>
      </div>

      {/* 3. Audience */}
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">3 · Audience</h2>
      <div className="mb-8 grid gap-4 lg:grid-cols-4">
        <Card title="Age band">
          <Bars rows={d.audience.age} total={d.total} />
        </Card>
        <Card title="Gender">
          <Bars rows={d.audience.gender} total={d.total} />
        </Card>
        <Card title="Diet">
          <Bars rows={d.audience.diet} total={d.total} />
        </Card>
        <Card title="BMI band">
          <Bars rows={d.audience.bmi} total={d.total} />
          <p className="mt-3 text-xs text-muted">
            With a safety flag: {d.audience.safety} ({pct(d.audience.safety, d.total)}%) · Pregnant or breastfeeding: {d.audience.pregnant}
          </p>
        </Card>
      </div>

      {/* 4. Scores */}
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">4 · Scores · average {d.scores.avg}</h2>
      <div className="mb-8 grid gap-4 lg:grid-cols-3">
        <Card title="Wellness Score bands">
          <Bars rows={d.scores.bands} total={d.total} />
        </Card>
        <Card title="Average per pillar">
          <ul className="space-y-1.5 text-sm">
            {d.scores.pillars.map((p) => (
              <li key={p.id} className="flex justify-between">
                <span className="text-forest">{p.name}</span>
                <span className="tabular-nums">{p.avg}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Most common “what pulled it down”">
          <Bars rows={d.scores.pulledDown} total={d.total} />
        </Card>
      </div>

      {/* 5. Report quality */}
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">5 · Report quality</h2>
      <div className="mb-4 grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Reports" value={q.reports} hint={q.writing ? `${q.writing} still writing` : `avg ${Math.round(q.avgMs / 100) / 10}s to write`} />
        <Stat label="With a failed field" value={`${failRate}%`} hint={failRate > 5 ? "Above 1 in 20: review the prompt" : "Under the 1-in-20 threshold"} />
        <Stat label="Passed clean" value={q.passed} />
        <Stat label="All from templates" value={q.allFallback} hint={`${q.noLlm} no AI (cap or key) · ${q.errors} errors`} />
        <Stat label="Timeouts" value={q.timeouts} />
        <Stat label="Unreadable replies" value={q.unreadable} />
      </div>
      <div className="mb-8 grid gap-4 lg:grid-cols-3">
        <Card title="Failures by rule">
          <Bars rows={q.byRule} total={q.reports} />
        </Card>
        <Card title="Failures by field">
          <Bars rows={q.byField} total={q.reports} />
        </Card>
        <Card title="Versions">
          <Bars rows={q.versions} total={q.reports} />
        </Card>
        <Card title="Failed fields (replaced by templates), newest first" className="lg:col-span-3">
          {q.examples.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-muted">
                  <tr className="border-b border-line/60">
                    <th className="py-2 pr-3 font-medium">Rule</th>
                    <th className="py-2 pr-3 font-medium">Field</th>
                    <th className="py-2 pr-3 font-medium">Failed on</th>
                    <th className="py-2 pr-3 font-medium">Text replaced</th>
                    <th className="py-2 pr-3 font-medium">Model</th>
                    <th className="py-2 font-medium">When</th>
                  </tr>
                </thead>
                <tbody>
                  {q.examples.map((x, i) => (
                    <tr key={i} className="border-b border-line/40 align-top last:border-0">
                      <td className="py-2 pr-3">
                        <Badge tone="warn">Rule {x.rule}</Badge>
                      </td>
                      <td className="py-2 pr-3 font-mono text-[11px] text-muted">{x.field}</td>
                      <td className="py-2 pr-3">
                        {x.match ? <span className="rounded bg-[#fbe9e4] px-1.5 py-0.5 font-medium text-[#a3301e]">{x.match}</span> : null}
                        <div className="mt-0.5 text-xs text-muted">{x.reason}</div>
                      </td>
                      <td className="py-2 pr-3 text-forest">{x.text ? `“${x.text}”` : "—"}</td>
                      <td className="py-2 pr-3 font-mono text-[11px] text-muted">{x.model ?? "—"}</td>
                      <td className="py-2 text-xs text-muted">{x.at ? new Date(x.at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty>No failed lines.</Empty>
          )}
        </Card>
      </div>

      {/* 6. Delivery */}
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">6 · Delivery</h2>
      <Card className="mb-8">
        {d.delivery.rows.length ? (
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted">
              <tr className="border-b border-line/60">
                <th className="py-2 font-medium">Channel</th>
                <th className="py-2 font-medium">Status</th>
                <th className="py-2 font-medium">Resend (limit reached)</th>
                <th className="py-2 text-right font-medium">Count</th>
              </tr>
            </thead>
            <tbody>
              {d.delivery.rows
                .sort((a, b) => a.channel.localeCompare(b.channel) || b.n - a.n)
                .map((r) => (
                  <tr key={`${r.channel}${r.status}${r.resend}`} className="border-b border-line/40 last:border-0">
                    <td className="py-2 capitalize">{r.channel}</td>
                    <td className="py-2">
                      <Badge tone={r.status === "failed" ? "bad" : r.status === "logged" ? "neutral" : "good"}>{r.status}</Badge>
                    </td>
                    <td className="py-2">{r.resend ? "yes" : "no"}</td>
                    <td className="py-2 text-right tabular-nums">{r.n}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        ) : (
          <Empty>No deliveries in this period.</Empty>
        )}
        <p className="mt-3 text-xs text-muted">
          Limit reached (2 reports in 30 days, latest report resent): {d.delivery.limitReached}. “logged” means the channel isn&apos;t connected yet (no SMTP, or no WhatsApp partner).
        </p>
      </Card>
    </>
  );
}
