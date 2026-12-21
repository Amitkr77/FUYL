import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { Skeleton } from "@/components/kit";
import { ProposalAnswer } from "@/components/visitor/answers";
import { HelpLink, VisitorShell } from "@/components/visitor/shell";
import { time12, weekdayLong } from "@/lib/format";
import { proposalByToken } from "@/server/consultations";

export const metadata: Metadata = { title: "A new time for your consultation", robots: { index: false } };

export default function ProposalPage(props: PageProps<"/booking/[token]">) {
  return (
    <VisitorShell help={false}>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <Proposal params={props.params} />
      </Suspense>
    </VisitorShell>
  );
}

async function Proposal({ params }: { params: PageProps<"/booking/[token]">["params"] }) {
  const { token } = await params;
  await connection();
  const p = await proposalByToken(token);
  if (!p) {
    return (
      <>
        <h1 className="text-[30px] font-semibold">This link has expired</h1>
        <p className="mt-3 text-[18px] text-muted-foreground">It was already used, or the offer has passed. You can pick a new time any time.</p>
        <a href="/book" className="mt-6 inline-flex h-14 items-center rounded-2xl bg-forest px-7 text-[18px] font-semibold text-white">
          Book a free consultation
        </a>
        <HelpLink />
      </>
    );
  }
  const r = p.request;
  return (
    <>
      <h1 className="text-[30px] leading-tight font-semibold">Hi {r.visitor.name.split(" ")[0]}, does this new time work?</h1>
      <p className="mt-3 text-[18px] text-muted-foreground">Your original time wasn&apos;t available, so we&apos;ve found another with {p.expertName}.</p>
      <div className="my-6 glass rounded-[20px] p-5">
        <p className="text-[15px] text-muted-foreground line-through">
          {weekdayLong(r.slotStart)}, {time12(r.slotStart)}
        </p>
        <p className="mt-1 text-[24px] font-semibold">
          {weekdayLong(r.proposedSlotStart!)}, {time12(r.proposedSlotStart!)}
        </p>
        <p className="mt-1 text-[16px]">
          20 minutes · {r.mode === "phone" ? "phone call" : "video call"} with {p.expertName}
        </p>
      </div>
      <ProposalAnswer token={token} />
      <HelpLink href={`/help?ref=${encodeURIComponent(r.id)}`} />
    </>
  );
}
