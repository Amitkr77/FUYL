import type { Metadata } from "next";
import { Suspense } from "react";
import { GuideAdmin } from "@/components/admin/guide-admin";
import { PageHeader, PageSkeleton } from "@/components/kit";
import { requireAdmin } from "@/server/admin-session";
import { cloudinaryConfigured } from "@/server/cloudinary";
import { allGuideItems } from "@/server/guide";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "How it works content" };

export default function GuideAdminPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  await requireAdmin();
  const [items, settings] = await Promise.all([allGuideItems(), getSettings()]);
  return (
    <>
      <PageHeader title="“How it works” content" eyebrow="For the FUYL team. What you make live here appears on How it works in the expert portal, for applicants, approved experts or both." />
      <GuideAdmin items={items} directVideo={cloudinaryConfigured()} whatsapp={settings.supportWhatsapp} />
    </>
  );
}
