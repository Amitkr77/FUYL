import { CheckCircle2, CircleDashed, Clock, ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Commercials } from "@/components/commercials";
import { PageSkeleton } from "@/components/kit";
import { buttonVariants } from "@/components/ui/button";
import { dayMonthLong } from "@/lib/format";
import { cn } from "@/lib/utils";
import { assessmentLink, productUrl } from "@/server/env";
import { getSignup } from "@/server/queries";
import { getSettings } from "@/server/settings";
import { currentExpert } from "@/server/session";

export const metadata: Metadata = { title: "Your application is with FUYL" };

export default function WelcomePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Welcome />
    </Suspense>
  );
}

function Step({ state, title, children }: { state: "done" | "now" | "next"; title: string; children?: React.ReactNode }) {
  const Icon = state === "done" ? CheckCircle2 : state === "now" ? Clock : CircleDashed;
  return (
    <li className="flex gap-3">
      <Icon className={cn("mt-0.5 size-5 shrink-0", state === "next" ? "text-muted-foreground" : "text-pine")} aria-hidden />
      <div>
        <p className={cn("font-semibold", state === "next" && "text-muted-foreground")}>{title}</p>
        {children ? <p className="text-[15px] text-muted-foreground">{children}</p> : null}
      </div>
    </li>
  );
}

const AFTER = [
  ["Your code and link", "Share them with customers; they get a discount and you earn on every order."],
  ["Free Consultation leads", "FUYL sends you people who booked a free call, matched to your profession and languages."],
  ["Earnings", "See each order and its commission; payouts land monthly."],
  ["Content", "Send recipes, posts and videos for FUYL to feature."],
] as const;

async function Welcome() {
  const me = await currentExpert();
  if (!me) redirect("/login");
  if (me.status === "active" || me.status === "paused") redirect("/dashboard");
  if (me.status !== "under_review") redirect("/join");
  const [{ expert: e, plan, agreement }, settings] = await Promise.all([getSignup(), getSettings()]);
  const first = (e.fullName || "there").split(" ")[0];
  return (
    <div className="space-y-8">
      <section className="glass rounded-[24px] p-6 sm:p-9">
        <p className="text-[15px] font-medium text-pine">Application sent{e.submittedAt ? ` on ${dayMonthLong(e.submittedAt)}` : ""}</p>
        <h1 className="mt-2 text-[32px] leading-tight font-semibold tracking-tight sm:text-[40px]">Thanks, {first}. FUYL is reviewing your profile.</h1>
        <p className="mt-3 max-w-2xl text-[17px] text-muted-foreground">
          We check your documents within 2 working days and message you on WhatsApp and email. While you wait, here&apos;s what to expect and what you&apos;ll be sharing.
        </p>
        <ol className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <Step state="done" title="Profile sent">
            Documents, agreement and payout details.
          </Step>
          <Step state="now" title="Document check">
            FUYL verifies what you uploaded.
          </Step>
          <Step state="next" title="Approval">
            Your code goes live.
          </Step>
          <Step state="next" title="Start sharing">
            Your dashboard opens.
          </Step>
        </ol>
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="glass rounded-[20px] p-6 sm:p-7">
          <h2 className="text-[21px] font-semibold">Your discount code</h2>
          {e.proposedCode ? (
            <>
              <p className="mt-4 rounded-2xl bg-forest px-5 py-4 text-center font-mono text-[26px] font-semibold tracking-wider text-white">{e.proposedCode}</p>
              <p className="mt-3 text-[15px] text-muted-foreground">It goes live in the FUYL store once you&apos;re approved. Customers who use it get their discount, and the order is credited to you.</p>
            </>
          ) : (
            <p className="mt-3 text-[15px] text-muted-foreground">FUYL creates your code when you&apos;re approved.</p>
          )}
        </section>

        <section className="glass rounded-[20px] p-6 sm:p-7">
          <h2 className="text-[21px] font-semibold">Get to know what you&apos;ll recommend</h2>
          <p className="mt-2 text-[16px] text-muted-foreground">Try it the way your customers will.</p>
          <div className="mt-5 space-y-3">
            <a href={productUrl()} target="_blank" rel="noopener" className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-white/70 px-5 py-4 text-[16px] font-medium hover:border-pine">
              <span>
                FUYL Complete+
                <span className="block text-[14px] font-normal text-muted-foreground">Ingredients, servings and reviews on fuyl.in</span>
              </span>
              <ExternalLink className="size-4 shrink-0 text-pine" aria-hidden />
            </a>
            <a href={assessmentLink("expert_welcome")} target="_blank" rel="noopener" className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-white/70 px-5 py-4 text-[16px] font-medium hover:border-pine">
              <span>
                The FUYL assessment
                <span className="block text-[14px] font-normal text-muted-foreground">Customers take it before their Free Consultation; take it yourself to see their report.</span>
              </span>
              <ExternalLink className="size-4 shrink-0 text-pine" aria-hidden />
            </a>
          </div>
        </section>
      </div>

      {plan ? (
        <section className="glass rounded-[20px] p-6 sm:p-7">
          <h2 className="text-[21px] font-semibold">How you&apos;ll earn</h2>
          <p className="mt-1 mb-5 text-[16px] text-muted-foreground">Your commercials as they stand. FUYL confirms them at approval, then they&apos;re locked.</p>
          <Commercials plan={plan} code={e.proposedCode} tds={{ percent: settings.tdsPercent, threshold: settings.tdsThreshold }} />
        </section>
      ) : null}

      <section className="glass rounded-[20px] p-6 sm:p-7">
        <h2 className="text-[21px] font-semibold">Once you&apos;re approved</h2>
        <ul className="mt-5 grid gap-4 sm:grid-cols-2">
          {AFTER.map(([t, d]) => (
            <li key={t} className="rounded-2xl bg-white/60 p-5 ring-1 ring-line">
              <p className="font-semibold">{t}</p>
              <p className="mt-1 text-[15px] text-muted-foreground">{d}</p>
            </li>
          ))}
        </ul>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <Link href="/join/how-it-works?from=wait" className={buttonVariants({ size: "lg", className: "rounded-xl" })}>
          See how it works
        </Link>
        <Link href="/join?view=application" className={buttonVariants({ variant: "outline", size: "lg", className: "rounded-xl" })}>
          View what you sent
        </Link>
        <a href={`/agreement/${encodeURIComponent(agreement.version)}`} target="_blank" rel="noopener" className={buttonVariants({ variant: "ghost", size: "lg", className: "rounded-xl" })}>
          Read the partner agreement
        </a>
        <p className="text-[15px] text-muted-foreground">
          Questions? Write to{" "}
          <a href={`mailto:${settings.supportEmail}`} className="font-medium text-foreground underline underline-offset-4">
            {settings.supportEmail}
          </a>
          .
        </p>
      </div>
    </div>
  );
}
