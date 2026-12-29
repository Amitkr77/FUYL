import type { Metadata } from "next";
import { Suspense } from "react";
import { ExpertsTable } from "@/components/admin/experts-table";
import { ParamTabs } from "@/components/admin/filters";
import { PageHeader, PageSkeleton, Panel } from "@/components/kit";
import { getExperts } from "@/server/admin-queries";

export const metadata: Metadata = { title: "Experts" };

export default function ExpertsPage(props: PageProps<"/admin/experts">) {
  return (
    <>
      <PageHeader title="Experts" eyebrow="Search, pause or suspend, edit profiles and availability, see each expert's funnel and earnings." />
      <Suspense fallback={<PageSkeleton />}>
        <List searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function List({ searchParams }: { searchParams: PageProps<"/admin/experts">["searchParams"] }) {
  const sp = await searchParams;
  const status = typeof sp.status === "string" ? sp.status : "active";
  const q = typeof sp.q === "string" ? sp.q : "";
  const { rows, counts } = await getExperts({ status, q, kind: "experts" });
  return (
    <>
      <form className="mb-4 flex gap-2" action="/admin/experts">
        <input type="hidden" name="status" value={status} />
        <input
          name="q"
          defaultValue={q}
          placeholder="Name, phone, code or city"
          aria-label="Search experts"
          className="h-11 w-full max-w-md rounded-xl border border-line bg-white/70 px-4 text-[15px]"
        />
        <button className="h-11 rounded-xl bg-forest px-5 text-[15px] font-semibold text-white">Search</button>
      </form>
      <ParamTabs
        param="status"
        fallback="active"
        options={[
          { value: "active", label: "Active", count: counts.active ?? 0 },
          { value: "paused", label: "Paused", count: counts.paused ?? 0 },
          { value: "suspended", label: "Suspended", count: counts.suspended ?? 0 },
          { value: "under_review", label: "Under review", count: counts.under_review ?? 0 },
          { value: "archived", label: "Archived", count: counts.archived ?? 0 },
          { value: "all", label: "All" },
        ]}
      />
      <Panel>
        <ExpertsTable rows={rows} />
      </Panel>
    </>
  );
}
