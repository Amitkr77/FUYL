import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader, PageSkeleton, Panel, PanelHeader, Pill, type Tone } from "@/components/kit";
import { ContentUpload } from "@/components/portal/content-upload";
import type { ContentStatus, ContentType } from "@/lib/domain/types";
import { CONTENT_LABEL, dayMonth } from "@/lib/format";
import { getContent } from "@/server/queries";

export const metadata: Metadata = { title: "My content" };

const TONE: Record<ContentStatus, Tone> = {
  submitted: "neutral",
  in_review: "info",
  changes_requested: "pending",
  approved: "approved",
  published: "solid",
  archived: "neutral",
};

const TYPE: Record<ContentType, string> = {
  video: "Video / Reel",
  image: "Image",
  carousel: "Carousel",
  article: "Article",
  tip: "Quick tip",
  testimonial: "Testimonial",
};


export default function ContentPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const { items } = await getContent();
  return (
    <>
      <PageHeader
        eyebrow="Nothing is used publicly until FUYL checks it for claims and approves it."
        title="My content"
        actions={<ContentUpload />}
      />
      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <Panel>
          <PanelHeader title="Your submissions" />
          {items.length === 0 ? <p className="text-muted-foreground">Nothing yet. Upload a reel, post or tip and FUYL will review it within a few working days.</p> : null}
          <ul className="space-y-4">
            {items.map((c) => (
              <li key={c.id} className="rounded-2xl border border-line p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm text-muted-foreground">
                      {TYPE[c.type]} · submitted {dayMonth(c.submittedAt)}
                    </p>
                    <p className="mt-1 text-[18px] font-semibold">{c.title}</p>
                    <p className="mt-1 text-muted-foreground">{c.caption}</p>
                  </div>
                  <Pill tone={TONE[c.status]}>{CONTENT_LABEL[c.status]}</Pill>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {c.tags.map((t) => (
                    <span key={t} className="rounded-full bg-muted px-3 py-1 text-sm">
                      {t}
                    </span>
                  ))}
                </div>
                <p className="mt-3 text-sm text-muted-foreground">
                  May be used on:{" "}
                  {[c.permissions.website && "website", c.permissions.instagram && "FUYL Instagram", c.permissions.ads && "paid ads"].filter(Boolean).join(", ") ||
                    "nowhere yet"}
                </p>
                {c.file || c.link ? (
                  <p className="mt-2 text-sm text-muted-foreground">
                    {c.file ? c.file.filename : null}
                    {c.file && c.link ? " · " : null}
                    {c.link ? (
                      <a href={c.link} target="_blank" rel="noreferrer noopener" className="underline">
                        link
                      </a>
                    ) : null}
                  </p>
                ) : null}
                {c.adminComment ? <p className="mt-3 rounded-xl bg-ember-wash p-3 text-[15px] text-ember-ink">FUYL: {c.adminComment}</p> : null}
                {c.status === "changes_requested" ? (
                  <div className="mt-3">
                    <ContentUpload item={c} />
                  </div>
                ) : null}
                {c.publishedWhere ? <p className="mt-3 text-[15px] font-medium text-mint-ink">Published · {c.publishedWhere}</p> : null}
              </li>
            ))}
          </ul>
        </Panel>
        <Panel>
          <PanelHeader title="How review works" />
          <ol className="space-y-4 text-[16px]">
            <li>
              <span className="font-semibold">1. You upload.</span> <span className="text-muted-foreground">A file or a link, and where FUYL may use it.</span>
            </li>
            <li>
              <span className="font-semibold">2. FUYL checks it.</span>{" "}
              <span className="text-muted-foreground">Mainly for health claims the law doesn&apos;t allow, like &ldquo;cures diabetes&rdquo;.</span>
            </li>
            <li>
              <span className="font-semibold">3. You hear back by email.</span>{" "}
              <span className="text-muted-foreground">Approved, or sent back with a note. Fix it and send it again from this page.</span>
            </li>
            <li>
              <span className="font-semibold">4. FUYL publishes it.</span> <span className="text-muted-foreground">Only where you allowed, credited to you.</span>
            </li>
          </ol>
        </Panel>
      </div>
    </>
  );
}
