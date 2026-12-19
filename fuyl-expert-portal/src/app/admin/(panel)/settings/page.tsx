import type { Metadata } from "next";
import { Suspense } from "react";
import { SettingsForm } from "@/components/admin/team-settings";
import { PageHeader, PageSkeleton, Panel } from "@/components/kit";
import { getSettingsPage } from "@/server/admin-queries";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Programme settings" eyebrow="The spec's open decisions that FUYL can change without a release. Every change is in the audit log." />
      <Suspense fallback={<PageSkeleton />}>
        <Form />
      </Suspense>
    </>
  );
}

async function Form() {
  const { settings } = await getSettingsPage();
  return (
    <Panel className="max-w-4xl">
      <SettingsForm s={settings} />
    </Panel>
  );
}
