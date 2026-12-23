import type { Metadata } from "next";
import { Suspense } from "react";
import { TemplateEditor } from "@/components/admin/template-editor";
import { PageHeader, PageSkeleton, Panel, PanelHeader, Pill } from "@/components/kit";
import { getTemplates } from "@/server/admin-queries";

export const metadata: Metadata = { title: "Message templates" };

const GROUPS: [string, string][] = [
  ["otp", "Codes"],
  ["visitor", "Visitors"],
  ["expert", "Experts"],
  ["client", "Experts' customers"],
  ["admin", "FUYL team alerts"],
];

export default function TemplatesPage() {
  return (
    <>
      <PageHeader
        title="Message templates"
        eyebrow="WhatsApp and email text for every automatic message. WhatsApp templates must be approved by Meta first; record the approved name and parameter order here."
      />
      <Suspense fallback={<PageSkeleton />}>
        <Templates />
      </Suspense>
    </>
  );
}

async function Templates() {
  const all = await getTemplates();
  return (
    <div className="space-y-6">
      {GROUPS.map(([prefix, title]) => {
        const items = all.filter((t) => t.id.split(".")[0] === prefix);
        if (!items.length) return null;
        return (
          <Panel key={prefix}>
            <PanelHeader title={title} />
            <div className="divide-y divide-line">
              {items.map((t) => (
                <details key={t.id} className="group py-3">
                  <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2">
                    <Pill tone={t.channel === "whatsapp" ? "approved" : "info"}>{t.channel === "whatsapp" ? "WhatsApp" : "Email"}</Pill>
                    <span className="text-[15px] font-medium">{t.description}</span>
                    {t.customised ? <Pill tone="pending">Edited</Pill> : null}
                    <span className="ml-auto font-mono text-[12px] text-muted-foreground">{t.id}</span>
                  </summary>
                  <div className="mt-3">
                    <TemplateEditor t={t} defaults={{ body: t.defaultBody, subject: t.defaultSubject }} customised={t.customised} />
                  </div>
                </details>
              ))}
            </div>
          </Panel>
        );
      })}
    </div>
  );
}
