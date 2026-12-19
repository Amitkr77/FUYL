import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader, PageSkeleton } from "@/components/kit";
import { ProfileEdit } from "@/components/portal/profile-edit";
import { getMe, getPayoutSummary } from "@/server/queries";

export const metadata: Metadata = { title: "Edit profile" };

export default function EditProfilePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Edit />
    </Suspense>
  );
}

async function Edit() {
  const [{ expert }, payout] = await Promise.all([getMe(), getPayoutSummary()]);
  return (
    <>
      <PageHeader
        eyebrow={<Link href="/profile" className="hover:underline">← Profile and agreement</Link>}
        title="Edit profile"
      />
      <ProfileEdit initial={expert} payout={payout} />
    </>
  );
}
