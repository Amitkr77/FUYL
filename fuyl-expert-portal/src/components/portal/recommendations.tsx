import { Pill, td, th, type Tone } from "@/components/kit";
import type { Recommendation, RecommendationStatus } from "@/lib/domain/types";
import { dayMonth } from "@/lib/format";

const REC_TONE: Record<RecommendationStatus, Tone> = { sent: "neutral", opened: "info", ordered: "ordered" };
const REC_LABEL: Record<RecommendationStatus, string> = { sent: "Sent", opened: "Opened", ordered: "Ordered" };

export function RecommendationsTable({ items }: { items: Recommendation[] }) {
  if (!items.length) return <p className="text-muted-foreground">You haven&apos;t sent any recommendations yet.</p>;
  return (
    <div className="-mx-4 overflow-x-auto">
      <table className="w-full min-w-[560px]">
        <thead className="border-b border-line">
          <tr>
            <th className={th}>Customer</th>
            <th className={th}>Sent</th>
            <th className={th}>Product</th>
            <th className={th}>Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {items.map((r) => (
            <tr key={r.id}>
              <td className={td}>{r.clientName}</td>
              <td className={td}>{dayMonth(r.sentAt)}</td>
              <td className={td}>{r.product.split(" · ")[0]}</td>
              <td className={td}>
                <Pill tone={REC_TONE[r.status]}>{REC_LABEL[r.status]}</Pill>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
