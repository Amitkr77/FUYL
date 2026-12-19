import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader, PageSkeleton } from "@/components/kit";
import { StatementView } from "@/components/statement";
import { getMyStatement } from "@/server/queries";

export const metadata: Metadata = { title: "Payout statement" };

export default function StatementPage(props: PageProps<"/earnings/statements/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <View params={props.params} />
    </Suspense>
  );
}

async function View({ params }: { params: PageProps<"/earnings/statements/[id]">["params"] }) {
  const { id } = await params;
  const s = await getMyStatement(id);
  if (!s) notFound();
  return (
    <>
      <PageHeader
        eyebrow={
          <Link href="/earnings" className="hover:underline print:hidden">
            ← Earnings
          </Link>
        }
        title="Payout statement"
      />
      <StatementView s={s} />
    </>
  );
}
