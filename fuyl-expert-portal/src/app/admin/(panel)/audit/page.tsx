import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader, PageSkeleton, Panel, td, th } from "@/components/kit";
import { dayMonth, time12 } from "@/lib/format";
import { getAudit } from "@/server/admin-queries";

export const metadata: Metadata = { title: "Audit log" };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

function short(v: unknown) {
  if (v === undefined || v === null) return "";
  const s = JSON.stringify(v);
  return s.length > 240 ? `${s.slice(0, 240)}…` : s;
}

export default function AuditPage(props: PageProps<"/admin/audit">) {
  return (
    <>
      <PageHeader title="Audit log" eyebrow="Every change to experts, consultations, orders, payouts, plans, agreements, templates and settings, with who made it." />
      <Suspense fallback={<PageSkeleton />}>
        <Log searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function Log({ searchParams }: { searchParams: PageProps<"/admin/audit">["searchParams"] }) {
  const sp = await searchParams;
  const f = { action: one(sp.action), object: one(sp.object), actor: one(sp.actor), page: one(sp.page) };
  const { rows, page, more } = await getAudit(f);
  const field = "h-11 rounded-xl border border-line bg-white/70 px-3 text-[15px]";
  const link = (p: number) => {
    const q = new URLSearchParams(Object.entries({ ...f, page: String(p) }).filter((e): e is [string, string] => Boolean(e[1])));
    return `/admin/audit?${q}`;
  };
  return (
    <>
      <form className="mb-5 flex flex-wrap items-end gap-2" action="/admin/audit">
        <label className="text-[14px]">
          <span className="mb-1 block text-muted-foreground">Action starts with</span>
          <input name="action" defaultValue={f.action} placeholder="payout." className={`${field} w-44`} />
        </label>
        <label className="text-[14px]">
          <span className="mb-1 block text-muted-foreground">Object id</span>
          <input name="object" defaultValue={f.object} className={`${field} w-56`} />
        </label>
        <label className="text-[14px]">
          <span className="mb-1 block text-muted-foreground">Actor id</span>
          <input name="actor" defaultValue={f.actor} className={`${field} w-56`} />
        </label>
        <button className="h-11 rounded-xl bg-forest px-5 text-[15px] font-semibold text-white">Filter</button>
      </form>
      <Panel>
        {rows.length === 0 ? (
          <p className="py-6 text-center text-muted-foreground">No entries.</p>
        ) : (
          <div className="overflow-x-auto">
<table className="w-full min-w-[960px]">
            <thead>
              <tr className="border-b border-line">
                <th className={th}>When</th>
                <th className={th}>Who</th>
                <th className={th}>Action</th>
                <th className={th}>Object</th>
                <th className={th}>Details</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-line align-top last:border-0">
                  <td className={`${td} whitespace-nowrap`}>
                    {dayMonth(r.at)}, {time12(r.at)}
                  </td>
                  <td className={td}>{r.actorName}</td>
                  <td className={`${td} font-mono text-[13px]`}>{r.action}</td>
                  <td className={`${td} font-mono text-[13px]`}>
                    <Link href={`/admin/audit?object=${encodeURIComponent(r.object)}`} className="text-forest hover:underline">
                      {r.object}
                    </Link>
                  </td>
                  <td className={`${td} max-w-md font-mono text-[12px] break-all text-muted-foreground`}>
                    {r.before !== undefined ? <span className="block">before {short(r.before)}</span> : null}
                    {r.after !== undefined ? <span className="block">after {short(r.after)}</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
</div>
        )}
      </Panel>
      <div className="mt-4 flex gap-3">
        {page > 1 ? (
          <Link href={link(page - 1)} className="text-forest underline">
            ← Newer
          </Link>
        ) : null}
        {more ? (
          <Link href={link(page + 1)} className="text-forest underline">
            Older →
          </Link>
        ) : null}
      </div>
    </>
  );
}
