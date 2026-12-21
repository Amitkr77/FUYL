import type { Metadata } from "next";
import { ResendVerification } from "@/components/portal/resend-verify";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader, PageSkeleton, Panel, PanelHeader, Pill } from "@/components/kit";
import { ReacceptAgreement } from "@/components/portal/reaccept";
import { PayoutSummaryView } from "@/components/join/steps";
import { buttonVariants } from "@/components/ui/button";
import { maskPhone } from "@/lib/phone";
import type { CommissionPlan } from "@/lib/domain/types";
import { dayMonthLong, formatDob, formatPhone, GENDER_LABEL, inr, professionName } from "@/lib/format";
import { planTermsPending } from "@/lib/signup";
import { currentAgreement, getMe, getPayoutSummary } from "@/server/queries";

export const metadata: Metadata = { title: "Profile and agreement" };

export default function ProfilePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Profile />
    </Suspense>
  );
}

function feeLine(p: CommissionPlan) {
  const pct = `${p.ownPercent}% on your clients, ${p.fuylLeadPercent}% on FUYL leads`;
  if (p.feeType === "flat") return `${inr(p.flatFee)} per order`;
  if (p.feeType === "flat_plus_percent") return `${inr(p.flatFee)} per order + ${pct}`;
  return pct;
}

function repeatLine(p: CommissionPlan) {
  if (p.repeat.kind === "same") return "Same rate on repeat orders";
  if (p.repeat.kind === "reduced") return `${p.repeat.percent}% on repeat orders`;
  return `No commission on repeat orders after ${p.repeat.months} months`;
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[150px_1fr] gap-4 py-3 sm:grid-cols-[200px_1fr]">
      <dt className="text-muted-foreground">{k}</dt>
      <dd className="font-medium">{v || "—"}</dd>
    </div>
  );
}

async function Profile() {
  const [{ expert: e, plan }, payout, agreement] = await Promise.all([getMe(), getPayoutSummary(), currentAgreement()]);
  const termsPending = planTermsPending(e, plan);
  const outdated = e.agreementVersion !== agreement.version || termsPending;
  return (
    <>
      <PageHeader
        eyebrow={`fuyl.in/experts/${e.refSlug}`}
        title="Profile and agreement"
        actions={
          <>
            {e.status === "paused" ? <Pill tone="pending">Paused</Pill> : <Pill tone="approved">Active</Pill>}
            <Link href="/profile/edit" className={buttonVariants({ size: "lg", className: "rounded-xl" })}>
              Edit profile
            </Link>
          </>
        }
      />
      {outdated ? (
        <div className="mb-6">
          <ReacceptAgreement agreement={agreement} plan={plan} termsAccepted={!termsPending} acceptedVersion={e.agreementVersion} fullName={e.fullName} phoneMasked={maskPhone(e.phone)} />
        </div>
      ) : null}
      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Panel>
          <PanelHeader title="Public profile" />
          <dl className="divide-y divide-line">
            <Row k="Name" v={e.fullName} />
            <Row k="Profession" v={professionName(e)} />
            <Row k="City" v={e.city} />
            <Row k="Qualification" v={e.qualification} />
            <Row k="Years of practice" v={e.yearsOfPractice} />
            <Row k="Practice" v={e.practiceName} />
            <Row k="Specialisations" v={e.specialisations.join(", ")} />
            <Row k="Languages" v={e.languages.join(", ")} />
            <Row k="Short bio" v={e.shortBio} />
            <Row
              k="Email"
              v={
                e.email ? (
                  <>
                    {e.email}
                    {e.emailVerifiedAt ? null : (
                      <span className="block">
                        <ResendVerification />
                      </span>
                    )}
                  </>
                ) : undefined
              }
            />
            <Row k="Mobile" v={formatPhone(e.phone)} />
            <Row k="Date of birth" v={e.dateOfBirth ? `${formatDob(e.dateOfBirth)} (not shown publicly)` : undefined} />
            <Row k="Gender" v={e.gender ? `${GENDER_LABEL[e.gender]} (not shown publicly)` : undefined} />
            <Row k="Instagram" v={e.instagram} />
            <Row k="Website" v={e.website} />
            <Row k="Free Consultations" v={e.consultationsOptIn ? "Taking FUYL leads" : "Not taking leads"} />
          </dl>
        </Panel>
        <div className="space-y-6">
          <Panel>
            <PanelHeader title="Your commission" aside={plan.name} />
            <dl className="divide-y divide-line">
              <Row k="You earn" v={feeLine(plan)} />
              <Row k="Repeat orders" v={repeatLine(plan)} />
              <Row k="Client discount" v={`${plan.customerDiscountPercent}% off with ${e.code}`} />
              <Row k="Hold period" v={`${plan.holdDays} days after delivery`} />
              <Row k="Minimum payout" v={inr(plan.minPayout)} />
            </dl>
          </Panel>
          <Panel>
            <PanelHeader title="Partner agreement" />
            <p className="text-[16px]">
              You accepted version <strong>{e.agreementVersion ?? "—"}</strong>
              {e.agreementAcceptedAt ? ` on ${dayMonthLong(e.agreementAcceptedAt)}` : ""}.
            </p>
            <p className="mt-2 text-muted-foreground">
              When FUYL publishes a new version you&apos;ll be asked to accept it here. Earnings keep accruing; payouts wait until you do.
            </p>
            {e.agreementVersion ? (
              <a href={`/agreement/${encodeURIComponent(e.agreementVersion)}`} target="_blank" rel="noopener" className="mt-3 inline-block font-medium text-pine hover:underline">
                View or print the agreement
              </a>
            ) : null}
          </Panel>
          <Panel>
            <PanelHeader title="Payout details" aside={<Link href="/profile/edit#payout" className="text-pine hover:underline">Change</Link>} />
            {payout ? <PayoutSummaryView payout={payout} /> : <p className="text-muted-foreground">No payout details yet. Add them so FUYL can pay you.</p>}
          </Panel>
        </div>
      </div>
    </>
  );
}
