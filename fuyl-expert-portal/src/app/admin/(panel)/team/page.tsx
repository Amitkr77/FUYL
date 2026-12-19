import type { Metadata } from "next";
import { Suspense } from "react";
import { AddAdminForm, AdminRowActions } from "@/components/admin/team-settings";
import { PageHeader, PageSkeleton, Panel, PanelHeader, Pill, td, th } from "@/components/kit";
import { getTeam } from "@/server/admin-queries";

export const metadata: Metadata = { title: "Team" };

export default function TeamPage() {
  return (
    <>
      <PageHeader
        title="Team"
        eyebrow="Who can sign in to this panel. Admins run the queue, review and payouts; super admins also approve payout batches, change plans, agreements, settings and the team."
      />
      <Suspense fallback={<PageSkeleton />}>
        <Team />
      </Suspense>
    </>
  );
}

async function Team() {
  const { admin, team } = await getTeam();
  return (
    <div className="space-y-6">
      <Panel>
        <PanelHeader title="Add someone" />
        <AddAdminForm />
      </Panel>
      <Panel>
        <div className="overflow-x-auto">
<table className="w-full min-w-[640px]">
          <thead>
            <tr className="border-b border-line">
              <th className={th}>Name</th>
              <th className={th}>Mobile</th>
              <th className={th}>Email</th>
              <th className={th}>Role</th>
              <th className={th} />
            </tr>
          </thead>
          <tbody>
            {team.map((a) => (
              <tr key={a.id} className={`border-b border-line last:border-0 ${a.active ? "" : "opacity-60"}`}>
                <td className={td}>
                  {a.name}
                  {!a.active ? <span className="block text-[13px] text-muted-foreground">No access</span> : null}
                </td>
                <td className={`${td} tabular`}>{a.phone}</td>
                <td className={td}>{a.email ?? "—"}</td>
                <td className={td}>
                  <Pill tone={a.role === "super_admin" ? "solid" : "neutral"}>{a.role === "super_admin" ? "Super admin" : "Admin"}</Pill>
                </td>
                <td className={td}>
                  <AdminRowActions a={a} self={a.id === admin.id} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
</div>
      </Panel>
    </div>
  );
}
