import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader, PageSkeleton } from "@/components/kit";
import { ProfileEdit } from "@/components/portal/profile-edit";
import { RaiseQuery } from "@/components/portal/raise-query";
import { editsOpenUntil, getMe, getPayoutSummary } from "@/server/queries";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Edit profile" };

export default function EditProfilePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Edit />
    </Suspense>
  );
}

async function Edit() {
  const [{ expert }, payout, settings] = await Promise.all([getMe(), getPayoutSummary(), getSettings()]);
  // Experts approved without payout details can add them once, without raising a query.
  if (!editsOpenUntil(expert) && !payout) {
    return (
      <>
        <PageHeader eyebrow={<Link href="/profile" className="hover:underline">← Profile and agreement</Link>} title="Add your payout details" />
        <ProfileEdit initial={expert} payout={null} tds={{ percent: settings.tdsPercent, threshold: settings.tdsThreshold }} payoutOnly />
      </>
    );
  }
  if (!editsOpenUntil(expert)) {
    return (
      <>
        <PageHeader eyebrow={<Link href="/profile" className="hover:underline">← Profile and agreement</Link>} title="Your details are locked" />
        <div className="glass max-w-2xl space-y-4 rounded-[20px] p-6 text-[16px] sm:p-7">
          <p>Since FUYL approved you, your profile, payout details and commercials can&apos;t be changed here. Tell us what needs to change and we&apos;ll update it, or open it for you to edit.</p>
          <RaiseQuery />
        </div>
      </>
    );
  }
  return (
    <>
      <PageHeader
        eyebrow={<Link href="/profile" className="hover:underline">← Profile and agreement</Link>}
        title="Edit profile"
      />
      <ProfileEdit initial={expert} payout={payout} tds={{ percent: settings.tdsPercent, threshold: settings.tdsThreshold }} />
    </>
  );
}
