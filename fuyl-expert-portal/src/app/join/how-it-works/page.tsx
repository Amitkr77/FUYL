import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/kit";
import { HowItWorks, type Tab } from "@/components/join/how-it-works";

const TAB_IDS: Tab[] = ["videos", "flowchart", "pictures", "questions"];
import { planProducts } from "@/lib/commission";
import { inr } from "@/lib/format";
import { ordinal, type GuideToken } from "@/lib/guide";
import { guideFor } from "@/server/guide";
import { planById, standardPlan } from "@/server/queries";
import { getSettings } from "@/server/settings";
import { shopPrices } from "@/server/shop-prices";
import { currentExpert } from "@/server/session";

export const metadata: Metadata = { title: "How it works" };

async function Content({ searchParams }: { searchParams: Promise<{ from?: string; tab?: string }> }) {
  const e = await currentExpert();
  if (!e) redirect("/login");
  const live = e.status === "active" || e.status === "paused";
  const [{ from, tab }, items, settings, prices, plan] = await Promise.all([
    searchParams,
    guideFor(live ? "active" : "applicants"),
    getSettings(),
    shopPrices(),
    (e.commissionPlanId ? planById(e.commissionPlanId).catch(() => null) : Promise.resolve(null)).then((p) => p ?? standardPlan()),
  ]);
  const complete = plan ? planProducts(plan).find((p) => p.product === "complete") : undefined;
  const rate = complete ? (complete.feeType === "flat" ? complete.own : Math.round((prices.complete * complete.own) / 100)) : 0;
  const values: Record<GuideToken, string> = {
    rate: inr(rate),
    discount: `${plan?.customerDiscountPercent ?? 10}%`,
    holdDays: String(plan?.holdDays ?? 7),
    minPayout: inr(plan?.minPayout ?? 500),
    payoutDay: ordinal(settings.payoutDay),
    tdsPercent: `${settings.tdsPercent}%`,
    tdsThreshold: inr(settings.tdsThreshold),
  };
  const back = live
    ? { href: "/dashboard", label: "Back to your dashboard" }
    : from === "wait" || e.status === "under_review"
      ? { href: "/join/welcome", label: "Back" }
      : { href: "/join", label: "Back to your terms" };
  return <HowItWorks items={items} values={values} back={back} whatsapp={settings.supportWhatsapp} initialTab={TAB_IDS.find((t) => t === tab) ?? "videos"} />;
}

export default function HowItWorksPage({ searchParams }: { searchParams: Promise<{ from?: string; tab?: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
