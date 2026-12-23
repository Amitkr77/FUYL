"use client";

import { useRouter } from "next/navigation";
import { AgreementStep } from "@/components/join/agreement-step";
import type { CommissionPlan } from "@/lib/domain/types";
import type { AgreementView } from "@/server/queries";

/** An active expert accepting a newer agreement version from the profile page. */
export function ReacceptAgreement(props: { agreement: AgreementView; plan: CommissionPlan; termsAccepted: boolean; acceptedVersion?: string; fullName: string; phoneMasked: string }) {
  const router = useRouter();
  return <AgreementStep {...props} locked={false} onAccepted={() => router.refresh()} />;
}
