import type { Metadata } from "next";
import { Suspense } from "react";
import { ExpertsTable } from "@/components/admin/experts-table";
import { ParamTabs } from "@/components/admin/filters";
import { PageHeader, PageSkeleton, Panel } from "@/components/kit";
import { getExperts } from "@/server/admin-queries";

export const metadata: Metadata = { title: "Applications" };

export default function ApplicationsPage(props: PageProps<"/admin/applications">) {
  return (
    <>
      <PageHeader title="Expert applications" eyebrow="Verify documents, approve, request changes and assign a commission plan." />
      <Suspense fallback={<PageSkeleton />}>
        <List searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function List({ searchParams }: { searchParams: PageProps<"/admin/applications">["searchParams"] }) {
  const sp = await searchParams;
  const status = typeof sp.status === "string" ? sp.status : "under_review";
  const { rows, counts } = await getExperts({ status, kind: "applicants" });
  return (
    <>
      <ParamTabs
        param="status"
        fallback="under_review"
        options={[
          { value: "under_review", label: "Under review", count: counts.under_review ?? 0 },
          { value: "changes_requested", label: "Changes requested", count: counts.changes_requested ?? 0 },
          { value: "draft", label: "Still signing up", count: counts.draft ?? 0 },
          { value: "suspended", label: "Suspended or not approved", count: counts.suspended ?? 0 },
          { value: "archived", label: "Archived", count: counts.archived ?? 0 },
        ]}
      />
      <Panel>
        <ExpertsTable rows={rows} review />
      </Panel>
    </>
  );
}
