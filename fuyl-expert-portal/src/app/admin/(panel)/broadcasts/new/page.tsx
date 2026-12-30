import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BulkComposer } from "@/components/admin/bulk-whatsapp";
import { PageHeader, PageSkeleton } from "@/components/kit";
import { requireAdmin } from "@/server/admin-session";
import { bulkTemplates } from "@/server/broadcasts";

export const metadata: Metadata = { title: "New bulk WhatsApp" };

export default function NewBroadcastPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  await requireAdmin("super_admin");
  const { templates, error } = await bulkTemplates();
  return (
    <>
      <PageHeader eyebrow={<Link href="/admin/broadcasts" className="hover:underline">← Bulk WhatsApp</Link>} title="New bulk message" />
      <BulkComposer templates={templates} templatesError={error} />
    </>
  );
}
