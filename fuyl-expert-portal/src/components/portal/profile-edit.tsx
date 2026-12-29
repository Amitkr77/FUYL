"use client";

import { useRouter } from "next/navigation";
import { ProfileForm, type ProfileInitial } from "@/components/join/profile-step";
import { PayoutForm } from "@/components/join/steps";
import type { PayoutSummary } from "@/server/queries";

export function ProfileEdit({ initial, payout, tds, payoutOnly }: { initial: ProfileInitial; payout: PayoutSummary | null; tds: { percent: number; threshold: number }; payoutOnly?: boolean }) {
  const router = useRouter();
  return (
    <div className="space-y-6">
      {payoutOnly ? null : <ProfileForm initial={initial} mode="edit" onSaved={() => router.refresh()} />}
      <section id="payout" className="scroll-mt-6 glass rounded-[20px] p-6 sm:p-7">
        <h2 className="mb-2 text-[21px] font-semibold">Payout details</h2>
        <p className="mb-6 text-[16px] text-muted-foreground">Changes apply from the next monthly payout. For your security, enter your PAN (and account number) again whenever you save.</p>
        <PayoutForm payout={payout} tds={tds} onSaved={() => (payoutOnly ? router.push("/profile") : router.refresh())} />
      </section>
    </div>
  );
}
