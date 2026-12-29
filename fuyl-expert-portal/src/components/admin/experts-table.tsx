import Link from "next/link";
import { Pill, td, th, type Tone } from "@/components/kit";
import { dayMonthLong, inr, professionName } from "@/lib/format";
import type { ExpertListRow } from "@/server/admin-queries";

export const STATUS_TONE: Record<string, Tone> = {
  draft: "neutral",
  under_review: "info",
  changes_requested: "pending",
  active: "approved",
  paused: "pending",
  suspended: "danger",
};
export const statusLabel = (s: string, rejected?: boolean) => (rejected && s === "suspended" ? "Not approved" : s.replace("_", " ").replace(/^\w/, (c) => c.toUpperCase()));

export function ExpertsTable({ rows, review = false }: { rows: ExpertListRow[]; review?: boolean }) {
  if (!rows.length) return <p className="py-8 text-center text-muted-foreground">Nobody here.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px]">
        <thead>
          <tr className="border-b border-line">
            <th className={th}>Expert</th>
            <th className={th}>Profession</th>
            <th className={th}>Status</th>
            {review ? <th className={th}>Sent for review</th> : <th className={th}>Plan · code</th>}
            {review ? null : <th className={`${th} text-right`}>Leads 30d</th>}
            {review ? null : <th className={`${th} text-right`}>Orders 30d</th>}
            {review ? null : <th className={`${th} text-right`}>Commission 30d</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={r.id} className="hover:bg-muted/50">
              <td className={td}>
                <Link href={`/admin/experts/${r.id}`} className="font-semibold text-pine hover:underline">
                  {r.name}
                </Link>
                <span className="block text-sm text-muted-foreground">
                  {r.city || "—"} · {r.phone}
                </span>
              </td>
              <td className={td}>{professionName(r)}</td>
              <td className={td}>
                <span className="flex flex-wrap gap-1.5">
                  {r.archived ? <Pill tone="neutral">Archived</Pill> : null}
                  <Pill tone={STATUS_TONE[r.status]}>{statusLabel(r.status, r.rejected)}</Pill>
                </span>
              </td>
              {review ? (
                <td className={td}>{r.submittedAt ? dayMonthLong(r.submittedAt) : "—"}</td>
              ) : (
                <td className={td}>
                  {r.plan ?? "—"}
                  {r.code ? <span className="block font-mono text-sm text-muted-foreground">{r.code}</span> : null}
                </td>
              )}
              {review ? null : <td className={`${td} text-right tabular`}>{r.leads30}</td>}
              {review ? null : <td className={`${td} text-right tabular`}>{r.orders30}</td>}
              {review ? null : <td className={`${td} text-right tabular`}>{inr(r.commission30)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
