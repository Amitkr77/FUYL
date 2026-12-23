import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Logo } from "@/components/kit";
const published = (iso: string) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
import { agreementByVersion } from "@/server/queries";
import { currentExpert } from "@/server/session";
import { PrintButton } from "./print-button";

export const metadata: Metadata = { title: "FUYL Expert Partner Agreement", robots: { index: false } };

export default function AgreementPage(props: PageProps<"/agreement/[version]">) {
  return (
    <main className="mx-auto max-w-3xl bg-white/70 px-6 py-10 print:px-0 print:py-0 sm:px-10">
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
        <Agreement params={props.params} />
      </Suspense>
    </main>
  );
}

async function Agreement({ params }: { params: PageProps<"/agreement/[version]">["params"] }) {
  const { version } = await params;
  const a = await agreementByVersion(decodeURIComponent(version));
  if (!a) notFound();
  // An expert who wrote their own wording of this version prints theirs.
  const me = await currentExpert();
  const own = me?.agreementText?.basedOn === a.version ? me.agreementText.body : undefined;
  return (
    <article>
      <div className="mb-8 flex items-center justify-between gap-4 rounded-xl bg-forest px-5 py-4 text-white print:hidden">
        <Logo tagline="Expert partner programme" inline />
        <PrintButton />
      </div>
      <h1 className="text-[28px] font-semibold tracking-tight">{a.title}</h1>
      <p className="mt-1 text-muted-foreground">{own ? (me?.code ? `Your wording, agreed with FUYL for ${me.fullName}` : `Your wording, proposed to FUYL for ${me?.fullName || "you"}`) : `Published ${published(a.publishedAt)}`}</p>
      <div className="mt-8 text-[16px] leading-relaxed whitespace-pre-line">{own ?? a.body}</div>
      <h2 className="mt-10 text-[20px] font-semibold">Key clauses accepted by the expert</h2>
      <ol className="mt-3 list-decimal space-y-2 pl-6 text-[16px]">
        {a.clauses.map((c) => (
          <li key={c.id}>{c.label}</li>
        ))}
      </ol>
    </article>
  );
}
