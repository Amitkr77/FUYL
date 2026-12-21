import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader, PageSkeleton } from "@/components/kit";
import { ProfileEdit } from "@/components/portal/profile-edit";
import { getMe, getPayoutSummary } from "@/server/queries";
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
