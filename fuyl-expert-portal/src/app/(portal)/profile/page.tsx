import { Commercials } from "@/components/commercials";
import type { Metadata } from "next";
import { ResendVerification } from "@/components/portal/resend-verify";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader, PageSkeleton, Panel, PanelHeader, Pill } from "@/components/kit";
import { PhotoField } from "@/components/join/photo-field";
import { ReacceptAgreement } from "@/components/portal/reaccept";
import { RaiseQuery } from "@/components/portal/raise-query";
import { PayoutSummaryView } from "@/components/join/steps";
import { buttonVariants } from "@/components/ui/button";
import { maskPhone } from "@/lib/phone";
import { dayMonthLong, formatDob, formatPhone, GENDER_LABEL, professionName, time12 } from "@/lib/format";
import { planTermsPending } from "@/lib/signup";
import { devVerifyLink } from "@/server/email-verify";
import { currentAgreement, editsOpenUntil, getMe, getPayoutSummary, leadPool } from "@/server/queries";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Profile and agreement" };

export default function ProfilePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Profile />
    </Suspense>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[120px_minmax(0,1fr)] gap-4 py-3 sm:grid-cols-[200px_minmax(0,1fr)]">
      <dt className="text-muted-foreground">{k}</dt>
      <dd className="font-medium break-words">{v || "—"}</dd>
    </div>
  );
}

async function Profile() {
  const [{ expert: e, plan }, payout, agreement, settings] = await Promise.all([getMe(), getPayoutSummary(), currentAgreement(), getSettings()]);
  const termsPending = planTermsPending(e, plan);
  const pool = leadPool(e);
  const verifyLink = e.email && !e.emailVerifiedAt ? await devVerifyLink(e.id) : undefined;
  const outdated = e.agreementVersion !== agreement.version || termsPending;
  const openUntil = editsOpenUntil(e);
  return (
    <>
      <PageHeader
        eyebrow={`Your code ${e.code}`}
        title="Profile and agreement"
        actions={
          <>
            {e.status === "paused" ? <Pill tone="pending">Paused</Pill> : <Pill tone="approved">Active</Pill>}
            {openUntil ? (
              <Link href="/profile/edit" className={buttonVariants({ size: "lg", variant: "outline", className: "rounded-xl" })}>
                Edit details
              </Link>
            ) : null}
            <RaiseQuery />
          </>
        }
      />
      {e.status === "paused" ? (
        <div className="mb-6 rounded-2xl bg-ember-wash px-5 py-4 text-[16px] text-ember-ink">
          <p className="font-semibold">FUYL has paused your account</p>
          <p className="mt-1">
            You won&apos;t get new Free Consultation leads while paused. Your code and link still work, and commission you earn is still paid. FUYL resumes
            accounts; if you have questions, write to{" "}
            <a href={`mailto:${settings.supportEmail}`} className="font-semibold underline">
              {settings.supportEmail}
            </a>
            .
          </p>
          {e.statusNote ? <p className="mt-2">Note from FUYL: {e.statusNote}</p> : null}
        </div>
      ) : null}
      {openUntil ? (
        <p className="mb-6 rounded-2xl bg-mint px-5 py-4 text-[16px] text-mint-ink">
          FUYL opened your profile and payout details for changes until {dayMonthLong(openUntil)}, {time12(openUntil)}. After that they lock again.
        </p>
      ) : (
        <p className="mb-6 rounded-2xl bg-white/60 px-5 py-4 text-[15px] text-muted-foreground ring-1 ring-line">
          Your profile, payout details and commercials are locked since FUYL approved you. You can view them here; to change anything, use Raise a query.
        </p>
      )}
      {outdated ? (
        <div className="mb-6">
          <ReacceptAgreement agreement={agreement} plan={plan} termsAccepted={!termsPending} acceptedVersion={e.agreementVersion} fullName={e.fullName} phoneMasked={maskPhone(e.phone)} />
        </div>
      ) : null}
      <div className="grid grid-cols-1 gap-6 *:min-w-0 xl:grid-cols-[1.4fr_1fr]">
        <Panel>
          <PanelHeader title="Public profile" />
          <PhotoField src="/api/photo" photoAt={e.photoAt} editable={!e.photoAt || Boolean(openUntil)} />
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
                        <ResendVerification devLink={verifyLink} />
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
            <Row
              k="Free Consultations"
              v={
                pool.inPool ? (
                  "Taking consultations"
                ) : (
                  <>
                    Not taking consultations
                    <span className="block text-[14px] font-normal text-muted-foreground">{pool.reason}</span>
                  </>
                )
              }
            />
          </dl>
        </Panel>
        <div className="space-y-6">
          <Panel>
            <PanelHeader title="Your commercials" aside={plan.name} />
            <Commercials plan={plan} code={e.code} tds={{ percent: settings.tdsPercent, threshold: settings.tdsThreshold }} />
            <p className="mt-3 text-sm text-muted-foreground">Locked since you were approved. To ask about them, use Raise a query.</p>
          </Panel>
          <Panel>
            <PanelHeader title="Partner agreement" />
            <p className="text-[16px]">
              {e.agreementVersion ? "You accepted the partner agreement" : "You haven't accepted the partner agreement yet"}
              {e.agreementAcceptedAt ? ` on ${dayMonthLong(e.agreementAcceptedAt)}` : ""}.
            </p>
            <p className="mt-2 text-muted-foreground">
              When FUYL updates the agreement you&apos;ll be asked to accept it here. Earnings keep accruing; payouts wait until you do.
            </p>
            {e.agreementVersion ? (
              <a href={`/agreement/${encodeURIComponent(e.agreementVersion)}`} target="_blank" rel="noopener" className="mt-2 inline-flex min-h-10 items-center font-medium text-pine hover:underline">
                View or print the agreement
              </a>
            ) : null}
          </Panel>
          <Panel>
            <PanelHeader title="Payout details" aside={openUntil || !payout ? <Link href="/profile/edit#payout" className="inline-flex min-h-10 items-center text-pine hover:underline">{payout ? "Change" : "Add"}</Link> : null} />
            {payout ? <PayoutSummaryView payout={payout} /> : <p className="text-muted-foreground">No payout details yet. Add them so FUYL can pay you.</p>}
          </Panel>
        </div>
      </div>
    </>
  );
}
