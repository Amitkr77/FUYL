import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ParamTabs } from "@/components/admin/filters";
import { Stars } from "@/components/feedback";
import { PageHeader, PageSkeleton, Panel, Pill, td, th, type Tone } from "@/components/kit";
import { buttonVariants } from "@/components/ui/button";
import type { ConsultationStatus } from "@/lib/domain/types";
import { CONSULT_LABEL, dayMonth, time12 } from "@/lib/format";
import { requireAdmin } from "@/server/admin-session";
import { consultationReport, reportFilters } from "@/server/consultation-report";

export const metadata: Metadata = { title: "Consultation records" };

const SHOWN = 500;
const TONE: Record<ConsultationStatus, Tone> = {
  requested: "pending",
  confirmed: "confirmed",
  rescheduled: "pending",
  reassigned: "info",
  cancelled: "neutral",
  completed: "approved",
  no_show: "danger",
};
const field = "h-10 rounded-xl border border-line bg-white/80 px-3 text-[14px]";

export default function ConsultationRecordsPage(props: PageProps<"/admin/consultations">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: { searchParams: PageProps<"/admin/consultations">["searchParams"] }) {
  await requireAdmin();
  const raw = await searchParams;
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(raw)) if (typeof v === "string" && v) sp.set(k, v);
  const f = reportFilters(sp);
  const view = sp.get("view") === "customers" ? "customers" : "bookings";
  const { rows, customers, experts, total } = await consultationReport(f);
  const dl = new URLSearchParams(sp);
  dl.delete("view");
  const repeatCustomers = customers.filter((c) => c.bookings > 1).length;

  return (
    <>
      <PageHeader
        title="Consultation records"
        eyebrow="Every Free Consultation with its customer, expert and feedback. Customers are matched by phone number, so repeat bookings are counted together."
        actions={
          <a href={`/api/admin/consultations?${dl}`} className={buttonVariants()}>
            Download Excel
          </a>
        }
      />

      <Panel className="mb-6">
        <form method="get" className="flex flex-wrap items-end gap-3">
          {view === "customers" ? <input type="hidden" name="view" value="customers" /> : null}
          <label className="grid gap-1 text-[13px] font-medium">
            Search
            <input name="q" defaultValue={f.q} placeholder="Name, phone or email" className={`${field} w-56`} />
          </label>
          <label className="grid gap-1 text-[13px] font-medium">
            Call from
            <input type="date" name="from" defaultValue={f.from} className={field} />
          </label>
          <label className="grid gap-1 text-[13px] font-medium">
            to
            <input type="date" name="to" defaultValue={f.to} className={field} />
          </label>
          <label className="grid gap-1 text-[13px] font-medium">
            Status
            <select name="status" defaultValue={f.status ?? "all"} className={field}>
              <option value="all">All</option>
              {Object.entries(CONSULT_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-[13px] font-medium">
            Expert
            <select name="expert" defaultValue={f.expertId ?? ""} className={`${field} max-w-52`}>
              <option value="">All experts</option>
              {experts.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-[13px] font-medium">
            Feedback
            <select name="rated" defaultValue={f.rated ?? "all"} className={field}>
              <option value="all">All</option>
              <option value="rated">Rated</option>
              <option value="not_rated">Not rated</option>
              <option value="low">1–2 stars</option>
            </select>
          </label>
          <label className="flex h-10 items-center gap-2 text-[14px]">
            <input type="checkbox" name="repeat" value="1" defaultChecked={f.repeat} className="size-4" />
            Repeat customers only
          </label>
          <button type="submit" className={buttonVariants({ variant: "outline" })}>
            Apply
          </button>
          {sp.size > (view === "customers" ? 1 : 0) ? (
            <Link href={view === "customers" ? "?view=customers" : "?"} className="h-10 content-center text-[14px] text-pine hover:underline">
              Clear
            </Link>
          ) : null}
        </form>
      </Panel>

      <Panel>
        <ParamTabs
          param="view"
          fallback="bookings"
          options={[
            { value: "bookings", label: "Bookings", count: rows.length },
            { value: "customers", label: "By customer", count: customers.length },
          ]}
        />
        <p className="mb-4 text-[14px] text-muted-foreground">
          {repeatCustomers ? `${repeatCustomers} ${repeatCustomers === 1 ? "customer has" : "customers have"} booked more than once. ` : ""}
          {total > SHOWN && view === "bookings" ? `Showing the latest ${SHOWN} of ${total}. The Excel file has them all.` : null}
        </p>
        {view === "bookings" ? <Bookings rows={rows.slice(0, SHOWN)} /> : <Customers rows={customers.slice(0, SHOWN)} />}
      </Panel>
    </>
  );
}

function Bookings({ rows }: { rows: Awaited<ReturnType<typeof consultationReport>>["rows"] }) {
  if (!rows.length) return <p className="text-[15px] text-muted-foreground">No consultations match these filters.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[1100px]">
        <thead>
          <tr>
            <th className={th}>Call</th>
            <th className={th}>Customer</th>
            <th className={th}>Concern areas</th>
            <th className={th}>Expert</th>
            <th className={th}>Status</th>
            <th className={th}>Rating and review</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={r.id} className="align-top">
              <td className={`${td} whitespace-nowrap`}>
                <p className="font-medium">{dayMonth(r.slotStart)}</p>
                <p className="text-[13px] text-muted-foreground">
                  {time12(r.slotStart)} · {r.mode === "phone" ? "Phone" : "Video"}
                </p>
              </td>
              <td className={td}>
                <p className="font-medium">{r.name}</p>
                <p className="tabular text-[13px] text-muted-foreground">{r.phone}</p>
                {r.visits > 1 ? (
                  <Link href={`?q=${encodeURIComponent(r.phone)}`} className="mt-1 inline-block rounded-full bg-sand px-2.5 py-0.5 text-[12px] font-medium hover:underline">
                    Booking {r.visit} of {r.visits}
                  </Link>
                ) : null}
              </td>
              <td className={`${td} max-w-56 text-[14px]`}>{r.goals.join(", ") || "—"}</td>
              <td className={td}>
                {r.expertId ? (
                  <Link href={`/admin/experts/${r.expertId}`} className="text-pine hover:underline">
                    {r.expertName}
                  </Link>
                ) : (
                  <span className="text-muted-foreground">{r.expertName}</span>
                )}
              </td>
              <td className={td}>
                <Pill tone={TONE[r.status]}>{r.statusLabel}</Pill>
                {r.ordered ? <p className="mt-1 text-[13px] text-forest">Ordered after call</p> : null}
              </td>
              <td className={`${td} max-w-sm`}>
                {r.rating ? (
                  <>
                    <Stars value={r.rating} />
                    {r.tags.length ? <p className="mt-1 text-[13px] text-muted-foreground">{r.tags.join(", ")}</p> : null}
                    {r.comment ? <p className="mt-1 text-[14px] whitespace-pre-line">{r.comment}</p> : null}
                  </>
                ) : (
                  <span className="text-[14px] text-muted-foreground">{r.status === "completed" ? "Not rated yet" : "—"}</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Customers({ rows }: { rows: Awaited<ReturnType<typeof consultationReport>>["customers"] }) {
  if (!rows.length) return <p className="text-[15px] text-muted-foreground">No customers match these filters.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[1000px]">
        <thead>
          <tr>
            <th className={th}>Customer</th>
            <th className={`${th} text-right`}>Bookings</th>
            <th className={th}>First and latest call</th>
            <th className={th}>Experts</th>
            <th className={th}>Concern areas</th>
            <th className={th}>Average rating</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((c) => (
            <tr key={c.phone} className="align-top">
              <td className={td}>
                <Link href={`?q=${encodeURIComponent(c.phone)}`} className="font-medium text-pine hover:underline">
                  {c.name}
                </Link>
                <p className="tabular text-[13px] text-muted-foreground">{c.phone}</p>
              </td>
              <td className={`${td} text-right tabular`}>
                {c.bookings}
                <p className="text-[13px] text-muted-foreground">{c.completed} completed</p>
              </td>
              <td className={`${td} whitespace-nowrap text-[14px]`}>
                {dayMonth(c.firstAt)}
                {c.bookings > 1 ? ` → ${dayMonth(c.lastAt)}` : ""}
              </td>
              <td className={`${td} text-[14px]`}>{c.experts.join(", ")}</td>
              <td className={`${td} max-w-56 text-[14px]`}>{c.goals.join(", ")}</td>
              <td className={td}>
                {c.averageRating !== null ? (
                  <span className="inline-flex items-center gap-2">
                    <Stars value={c.averageRating} />
                    <span className="text-[14px] tabular">{c.averageRating.toFixed(1)}</span>
                  </span>
                ) : (
                  <span className="text-[14px] text-muted-foreground">—</span>
                )}
                {c.ordered ? <p className="mt-1 text-[13px] text-forest">Ordered</p> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
