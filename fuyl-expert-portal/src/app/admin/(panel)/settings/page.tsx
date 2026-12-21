import type { Metadata } from "next";
import { Suspense } from "react";
import { GoogleCalendarCard, SettingsForm } from "@/components/admin/team-settings";
import { PageHeader, PageSkeleton, Panel, PanelHeader } from "@/components/kit";
import { getSettingsPage } from "@/server/admin-queries";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage({ searchParams }: PageProps<"/admin/settings">) {
  return (
    <>
      <PageHeader title="Programme settings" eyebrow="The spec's open decisions that FUYL can change without a release. Every change is in the audit log." />
      <Suspense fallback={<PageSkeleton />}>
        <Form searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Form({ searchParams }: { searchParams: PageProps<"/admin/settings">["searchParams"] }) {
  const { settings, google, redirectUri } = await getSettingsPage();
  const q = await searchParams;
  const result = q.google === "connected" ? { ok: true } : q.google === "error" ? { ok: false, reason: typeof q.reason === "string" ? q.reason.slice(0, 300) : undefined } : undefined;
  return (
    <div className="max-w-4xl space-y-6">
      <Panel>
        <PanelHeader title="Google Calendar and Meet" />
        <GoogleCalendarCard status={google} redirectUri={redirectUri} result={result} />
      </Panel>
      <Panel>
        <SettingsForm s={settings} />
      </Panel>
    </div>
  );
}
