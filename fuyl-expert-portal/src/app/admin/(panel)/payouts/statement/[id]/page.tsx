import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader, PageSkeleton } from "@/components/kit";
import { StatementView } from "@/components/statement";
import { getAdminStatement } from "@/server/admin-queries";

export const metadata: Metadata = { title: "Statement" };

export default function AdminStatementPage(props: PageProps<"/admin/payouts/statement/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <View params={props.params} />
    </Suspense>
  );
}

async function View({ params }: { params: PageProps<"/admin/payouts/statement/[id]">["params"] }) {
  const { id } = await params;
  const s = await getAdminStatement(id);
  if (!s) notFound();
  return (
    <>
      <PageHeader
        eyebrow={
          <Link href={`/admin/payouts/${s.payout.batchId}`} className="hover:underline">
            ← Batch
          </Link>
        }
        title={`Statement for ${s.expert.name}`}
      />
      <StatementView s={s} />
    </>
  );
}
