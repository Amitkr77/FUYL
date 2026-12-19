import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ContentReview } from "@/components/admin/content-review";
import { ParamTabs } from "@/components/admin/filters";
import { PageHeader, PageSkeleton, Panel, Pill, type Tone } from "@/components/kit";
import type { ContentStatus } from "@/lib/domain/types";
import { CONTENT_LABEL, dayMonthLong, PROFESSION_LABEL } from "@/lib/format";
import { getContentQueue } from "@/server/admin-queries";

export const metadata: Metadata = { title: "Content review" };

const TONE: Record<ContentStatus, Tone> = {
  submitted: "pending",
  in_review: "info",
  changes_requested: "danger",
  approved: "approved",
  published: "solid",
  archived: "neutral",
};

const kb = (n: number) => (n > 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export default function ContentPage(props: PageProps<"/admin/content">) {
  return (
    <>
      <PageHeader title="Content review" eyebrow="Check claims, approve, and record where expert content is used. Experts see your comments by email and on their content page." />
      <Suspense fallback={<PageSkeleton />}>
        <Queue searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function Queue({ searchParams }: { searchParams: PageProps<"/admin/content">["searchParams"] }) {
  const sp = await searchParams;
  const status = typeof sp.status === "string" ? sp.status : "open";
  const { items, counts } = await getContentQueue(status);
  return (
    <>
      <ParamTabs
        param="status"
        fallback="open"
        options={[
          { value: "open", label: "To review", count: (counts.submitted ?? 0) + (counts.in_review ?? 0) },
          { value: "changes_requested", label: "Changes asked", count: counts.changes_requested ?? 0 },
          { value: "approved", label: "Approved", count: counts.approved ?? 0 },
          { value: "published", label: "Published", count: counts.published ?? 0 },
          { value: "archived", label: "Archived", count: counts.archived ?? 0 },
        ]}
      />
      {items.length === 0 ? (
        <Panel>
          <p className="py-6 text-center text-muted-foreground">Nothing here.</p>
        </Panel>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {items.map((c) => (
            <Panel key={c.id} className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[18px] font-semibold">{c.title}</p>
                  <p className="text-[14px] text-muted-foreground">
                    <Link href={`/admin/experts/${c.expertId}`} className="text-forest hover:underline">
                      {c.expertName}
                    </Link>
                    {c.profession ? ` · ${PROFESSION_LABEL[c.profession as keyof typeof PROFESSION_LABEL] ?? c.profession}` : ""} · {c.type} · sent {dayMonthLong(c.submittedAt)}
                  </p>
                </div>
                <Pill tone={TONE[c.status]}>{CONTENT_LABEL[c.status]}</Pill>
              </div>
              {c.caption ? <p className="whitespace-pre-wrap text-[15px]">{c.caption}</p> : null}
              <p className="text-[14px]">
                {c.file ? (
                  <a href={`/api/admin/content/${c.id}`} className="font-semibold text-forest underline">
                    Download {c.file.filename} ({kb(c.file.size)})
                  </a>
                ) : null}
                {c.link ? (
                  <>
                    {c.file ? " · " : ""}
                    <a href={c.link} target="_blank" rel="noreferrer noopener" className="font-semibold text-forest underline">
                      Open link
                    </a>
                  </>
                ) : null}
              </p>
              <p className="text-[14px] text-muted-foreground">
                Tags: {c.tags.join(", ") || "—"} · May use on:{" "}
                {[c.permissions.website && "website", c.permissions.instagram && "Instagram", c.permissions.ads && "ads"].filter(Boolean).join(", ") || "nothing yet"}
              </p>
              {c.adminComment ? <p className="rounded-xl bg-sand p-3 text-[14px]">Last comment: {c.adminComment}</p> : null}
              {c.publishedWhere ? <p className="text-[14px]">Published: {c.publishedWhere}</p> : null}
              <div className="border-t border-line pt-3">
                <ContentReview id={c.id} status={c.status} checklist={c.checklist} />
              </div>
            </Panel>
          ))}
        </div>
      )}
    </>
  );
}
