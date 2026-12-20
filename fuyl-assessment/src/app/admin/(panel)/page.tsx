import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Card, Empty, PageHeader, Stat, btn } from "@/components/admin/ui";
import { requireAdminPage } from "@/lib/admin/auth";
import { dashboard, homeSummary } from "@/std/admin";

export const dynamic = "force-dynamic";

const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : "—");

function TopList({ rows, total }: { rows: { key: string; label: string; n: number }[]; total: number }) {
  if (!rows.length) return <Empty>Nothing yet.</Empty>;
  const max = Math.max(...rows.map((r) => r.n));
  return (
    <ul className="space-y-2 text-sm">
      {rows.slice(0, 6).map((r) => (
        <li key={r.key} className="grid grid-cols-[minmax(6rem,1fr)_minmax(3rem,8rem)_3.5rem] items-center gap-3">
          <span className="truncate text-forest" title={r.label}>
            {r.label}
          </span>
          <span className="h-2 rounded-full bg-cream">
            <span className="block h-2 rounded-full bg-teal" style={{ width: `${(r.n / max) * 100}%` }} />
          </span>
          <span className="text-right tabular-nums text-muted">{pct(r.n, total)}</span>
        </li>
      ))}
    </ul>
  );
}

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const admin = await requireAdminPage();
  const { denied } = await searchParams;
  const [d, home] = await Promise.all([dashboard({ days: 30 }), homeSummary(14)]);
  const { funnel, quality, scores } = d;
  const maxDay = Math.max(1, ...home.daily.map((x) => x.n));
  const concerns = d.demand.concerns
    .flatMap((a) => a.rows.map((r) => ({ ...r, key: `${a.area}:${r.key}` })))
    .sort((p, q) => q.n - p.n);
  const aiWritten = quality.reports - quality.allFallback - quality.writing;
  const isAdmin = admin.role === "admin";

  return (
    <>
      <PageHeader
        title="Dashboard"
        description="The standard assessment at a glance: last 30 days unless marked otherwise."
        actions={
          isAdmin ? (
            <Link href="/admin/standard" className={btn("secondary")}>
              Full analytics <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          ) : undefined
        }
      />
      {denied && <p className="mb-6 rounded-xl bg-[#fde8e4] px-4 py-3 text-sm text-[#a3301e]">You don&rsquo;t have permission to open that page.</p>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Completed today" value={home.today} hint={`${home.week} in the last 7 days`} />
        <Stat label="Completed (30 days)" value={d.total} hint={`${home.allTime} all time`} />
        <Stat label="Finish rate" value={pct(d.total, funnel.started)} hint={`${funnel.started} started the quiz`} />
        <Stat label="Clicked to shop" value={pct(funnel.shopClicked, d.total)} hint={`${funnel.viewed} opened their report`} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card title="Completions per day (last 14 days)">
          <div className="flex h-36 items-end gap-1.5" role="img" aria-label="Completions per day">
            {home.daily.map((x) => (
              <div key={x.day} className="flex flex-1 flex-col items-center gap-1" title={`${x.day}: ${x.n}`}>
                <span className="text-[10px] tabular-nums text-muted">{x.n || ""}</span>
                <span className="w-full rounded-t-md bg-teal/80" style={{ height: `${Math.max(2, (x.n / maxDay) * 100)}px` }} />
              </div>
            ))}
          </div>
          <div className="mt-1.5 flex justify-between text-[10px] text-muted">
            <span>{home.daily[0]?.day.slice(5)}</span>
            <span>Today</span>
          </div>
        </Card>

        <Card title="Health of the system">
          <dl className="space-y-3 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-muted">Average Wellness Score</dt>
              <dd className="tabular-nums text-forest">{d.total ? scores.avg : "—"}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted">Reports written by AI</dt>
              <dd className="tabular-nums text-forest">{pct(aiWritten, quality.reports - quality.writing)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted">Reports with a line replaced</dt>
              <dd className="tabular-nums text-forest">{pct(quality.withFailure, quality.reports)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted">AI cost</dt>
              <dd className="tabular-nums text-forest">${quality.costUsd.toFixed(3)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted">Open deletion requests</dt>
              <dd className="tabular-nums text-forest">
                {isAdmin && home.pendingDeletions ? (
                  <Link href="/admin/standard/contacts?view=deletions" className="text-teal-deep underline">
                    {home.pendingDeletions}
                  </Link>
                ) : (
                  home.pendingDeletions
                )}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted">Companies</dt>
              <dd className="tabular-nums text-forest">{home.companies}</dd>
            </div>
          </dl>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Top priority areas">
          <TopList rows={d.demand.areas} total={d.total} />
        </Card>
        <Card title="Top concerns">
          <TopList rows={concerns} total={d.total} />
        </Card>
      </div>
    </>
  );
}
