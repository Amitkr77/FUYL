import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PublishAgreement } from "@/components/admin/agreement-form";
import { STATUS_TONE, statusLabel } from "@/components/admin/experts-table";
import { ActButton } from "@/components/admin/ui";
import { remindAgreement } from "@/server/admin-actions";
import { PageHeader, PageSkeleton, Panel, PanelHeader, Pill, td, th } from "@/components/kit";
import { dayMonthLong, PROFESSION_LABEL } from "@/lib/format";
import { getAgreements } from "@/server/admin-queries";

export const metadata: Metadata = { title: "Agreements" };

export default function AgreementsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Agreements />
    </Suspense>
  );
}

async function Agreements() {
  const { admin, versions, experts, latest } = await getAgreements();
  const outdated = experts.filter((e) => ["active", "paused"].includes(e.status) && e.agreementVersion !== latest);
  return (
    <>
      <PageHeader
        title="Agreements"
        eyebrow="Experts accept each version with an OTP; the time, IP and version are kept. Anyone on an old version is held out of payouts until they accept."
        actions={admin.role === "super_admin" ? <PublishAgreement latest={versions[0]} /> : null}
      />
      <Panel className="mb-6">
        <PanelHeader title="Versions" />
        <div className="overflow-x-auto">
<table className="w-full min-w-[560px]">
          <thead>
            <tr className="border-b border-line">
              <th className={th}>Version</th>
              <th className={th}>Title</th>
              <th className={th}>Published</th>
              <th className={`${th} text-right`}>On this version</th>
              <th className={th} />
            </tr>
          </thead>
          <tbody>
            {versions.map((v) => (
              <tr key={v.id} className="border-b border-line last:border-0">
                <td className={td}>
                  {v.id} {v.id === latest ? <Pill tone="approved">Current</Pill> : null}
                </td>
                <td className={td}>{v.title}</td>
                <td className={td}>{dayMonthLong(v.publishedAt)}</td>
                <td className={`${td} text-right tabular`}>{v.accepted}</td>
                <td className={td}>
                  <Link href={`/agreement/${v.id}`} className="text-forest underline" target="_blank">
                    Read
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
</div>
      </Panel>

      <Panel>
        <PanelHeader title={outdated.length ? `${outdated.length} approved experts haven't accepted ${latest}` : "Every approved expert is on the current version"} />
        <div className="overflow-x-auto">
<table className="w-full min-w-[640px]">
          <thead>
            <tr className="border-b border-line">
              <th className={th}>Expert</th>
              <th className={th}>Status</th>
              <th className={th}>Accepted</th>
              <th className={th}>When</th>
              <th className={th} />
            </tr>
          </thead>
          <tbody>
            {experts.map((e) => (
              <tr key={e.id} className="border-b border-line last:border-0">
                <td className={td}>
                  <Link href={`/admin/experts/${e.id}`} className="text-forest hover:underline">
                    {e.fullName || e.id}
                  </Link>
                  <span className="block text-[13px] text-muted-foreground">{PROFESSION_LABEL[e.profession]}</span>
                </td>
                <td className={td}>
                  <Pill tone={STATUS_TONE[e.status]}>{statusLabel(e.status)}</Pill>
                </td>
                <td className={td}>{e.agreementVersion ? <Pill tone={e.agreementVersion === latest ? "approved" : "pending"}>{e.agreementVersion}</Pill> : <span className="text-muted-foreground">Not yet</span>}</td>
                <td className={td}>{e.agreementAcceptedAt ? dayMonthLong(e.agreementAcceptedAt) : "—"}</td>
                <td className={`${td} text-right`}>
                  {e.agreementVersion !== latest && (e.status === "active" || e.status === "paused") ? (
                    <ActButton action={remindAgreement.bind(null, e.id)}>Remind</ActButton>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
</div>
      </Panel>
    </>
  );
}
