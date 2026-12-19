import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader, PageSkeleton, Panel, PanelHeader, SampleNote } from "@/components/kit";
import { RecommendForm } from "@/components/portal/earnings-widgets";
import { RecommendationsTable } from "@/components/portal/recommendations";
import { dayMonth, GOAL_LABEL } from "@/lib/format";
import { getRecommendContext } from "@/server/queries";
import { PRODUCT_OPTIONS } from "@/lib/products";

export const metadata: Metadata = { title: "Recommend to a client" };

export default function RecommendPage({ searchParams }: PageProps<"/recommend">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Recommend searchParams={searchParams} />
    </Suspense>
  );
}

async function Recommend({ searchParams }: { searchParams: PageProps<"/recommend">["searchParams"] }) {
  const sp = await searchParams;
  const d = await getRecommendContext();
  const leads = d.leads.map((r) => ({
    id: r.id,
    name: r.visitor.name,
    label: `${r.visitor.name} · ${dayMonth(r.slotStart)} · ${GOAL_LABEL[r.visitor.goals[0] ?? "general_wellness"]}${r.recommendedAt ? " · sent before" : ""}`,
  }));

  return (
    <>
      <PageHeader eyebrow="FUYL sends your client a WhatsApp with your name, the product link and your code applied." title="Recommend to a client" />
      <div className="grid gap-6 xl:grid-cols-[1fr_1.2fr]">
        <Panel>
          <PanelHeader title="Send a recommendation" className="mb-4" />
          <RecommendForm
            products={PRODUCT_OPTIONS}
            leads={leads}
            initialLeadId={typeof sp.lead === "string" ? sp.lead : undefined}
          />
          <p className="mt-5 text-sm text-muted-foreground">
            We use your client&apos;s number only to send this message and to match their order to you. The message says you are a paid
            FUYL partner.
          </p>
        </Panel>
        <Panel>
          <PanelHeader title="Recommendations sent" aside="Sent → Opened → Ordered" />
          <RecommendationsTable items={d.recommendations} />
        </Panel>
      </div>
      <SampleNote />
    </>
  );
}
