import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/kit";
import { FeedbackForm } from "@/components/visitor/answers";
import { HelpLink, VisitorShell } from "@/components/visitor/shell";
import { feedbackTarget } from "@/server/queries";

export const metadata: Metadata = { title: "How was your consultation?", robots: { index: false } };

export default function FeedbackPage(props: PageProps<"/feedback/[id]">) {
  return (
    <VisitorShell help={false}>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <Feedback params={props.params} />
      </Suspense>
    </VisitorShell>
  );
}

async function Feedback({ params }: { params: PageProps<"/feedback/[id]">["params"] }) {
  const { id } = await params;
  const t = await feedbackTarget(id);
  if (!t) return <p className="text-[18px]">This link isn&apos;t valid.</p>;
  const help = <HelpLink href={`/help?ref=${encodeURIComponent(id)}`} />;
  if (t.done)
    return (
      <>
        <p className="rounded-2xl bg-mint p-5 text-[18px] text-mint-ink">Thanks, we already have your feedback for this call.</p>
        {help}
      </>
    );
  return (
    <>
      <h1 className="mb-2 text-[30px] leading-tight font-semibold">Hi {t.firstName}, thanks for talking to {t.expertName}</h1>
      <p className="mb-6 text-[18px] text-muted-foreground">How did it go? It takes a few seconds. Your name and number are never shown to your expert.</p>
      <FeedbackForm id={id} />
      {help}
    </>
  );
}
