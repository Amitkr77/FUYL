import type { Metadata } from "next";
import { Suspense } from "react";
import { MatrixEditor } from "@/components/admin/matrix-editor";
import { PageHeader, PageSkeleton } from "@/components/kit";
import { requireAdmin } from "@/server/admin-session";
import { getMatrix } from "@/server/score-matrix";
import { shopPrices } from "@/server/shop-prices";

export const metadata: Metadata = { title: "Score matrix" };

export default function ScoreMatrixPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const admin = await requireAdmin();
  const [matrix, prices] = await Promise.all([getMatrix(), shopPrices()]);
  return (
    <>
      <PageHeader
        title="From score to commission"
        eyebrow="For the FUYL team only. New experts answer “About your practice”; their points add up to a score, and the score sets the rate per box they're offered. Offers already made keep the matrix they were scored with."
      />
      <MatrixEditor matrix={matrix} boxPrice={prices.complete} canEdit={admin.role === "super_admin"} />
    </>
  );
}
