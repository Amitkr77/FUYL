"use client";

import Link from "next/link";
import { ArrowRight, FileText, Play } from "lucide-react";
import { useState } from "react";
import type { GuideItem } from "@/lib/domain/types";
import { fillTokens, youtubeEmbed, type GuideToken } from "@/lib/guide";
import { cn } from "@/lib/utils";

/**
 * "How it works" for experts: watch it (videos), follow it (flowchart),
 * see it (picture guide) or look up one question. What's here is what the
 * FUYL team publishes in Admin → How it works; the flowchart is built in.
 */

export type Tab = "videos" | "flowchart" | "pictures" | "questions";
const TABS: [Tab, string][] = [
  ["videos", "Videos"],
  ["flowchart", "Flowchart"],
  ["pictures", "Picture guide"],
  ["questions", "Questions"],
];

const fileUrl = (i: GuideItem) => `/api/guide/${i.id}`;

function Player({ item }: { item: GuideItem }) {
  const embed = item.youtubeUrl ? youtubeEmbed(item.youtubeUrl) : null;
  if (embed) return <iframe src={embed} title={item.title} className="aspect-video w-full rounded-[24px] bg-forest-2" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowFullScreen />;
  const src = item.videoUrl ?? (item.contentType?.startsWith("video/") ? fileUrl(item) : null);
  if (!src) return null;
  return (
    <video key={src} src={src} controls playsInline preload="metadata" className="aspect-video w-full rounded-[24px] bg-forest-2">
      <track kind="captions" />
    </video>
  );
}

function Flow({ title, steps }: { title: string; steps: [string, string, "you" | "plain" | "earn"][] }) {
  return (
    <div>
      <h3 className="mb-4 text-[22px] font-medium">{title}</h3>
      <ol className="grid gap-3 md:grid-cols-4 md:gap-0">
        {steps.map(([who, what, tone], i) => (
          <li key={who + what} className="flex flex-col items-stretch md:flex-row md:items-center">
            <div className={cn("flex-1 rounded-2xl p-5", tone === "you" ? "bg-[#e3ebcd]" : tone === "earn" ? "bg-forest text-white" : "bg-[#eef2ee]")}>
              <p className="text-[15px] font-semibold">{who}</p>
              <p className="mt-2 text-[18px] leading-snug">{what}</p>
            </div>
            {i < steps.length - 1 ? <ArrowRight className="mx-auto my-1 size-5 rotate-90 text-forest md:mx-2 md:my-0 md:rotate-0" aria-hidden /> : null}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function HowItWorks({
  items,
  values,
  back,
  whatsapp,
  initialTab = "videos",
}: {
  items: GuideItem[];
  values: Record<GuideToken, string>;
  back: { href: string; label: string };
  whatsapp?: string;
  initialTab?: Tab;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const videos = items.filter((i) => i.kind === "video");
  const pictures = items.filter((i) => i.kind === "image");
  const charts = items.filter((i) => i.kind === "flowchart" || i.kind === "pdf");
  const faqs = items.filter((i) => i.kind === "faq");
  const [playing, setPlaying] = useState<string | undefined>(videos[0]?.id);
  const current = videos.find((v) => v.id === playing) ?? videos[0];
  const fill = (t?: string) => fillTokens(t ?? "", values);

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[40px] leading-tight font-medium tracking-tight sm:text-[52px]">How it works</h1>
          <p className="mt-2 text-[18px] text-muted-foreground">Watch it, follow it, or look up one question.</p>
        </div>
        <Link href={back.href} className="mt-4 text-[17px] font-medium text-pine underline underline-offset-4">
          {back.label}
        </Link>
      </div>

      <div role="tablist" aria-label="How it works" className="mt-8 flex flex-wrap gap-3">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={cn("h-12 rounded-full border px-6 text-[17px] font-medium", tab === id ? "border-forest bg-forest text-white" : "border-line bg-white hover:border-sage")}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-6" role="tabpanel">
        {tab === "videos" ? (
          videos.length ? (
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
              <div className="space-y-3">
                {current ? <Player item={current} /> : null}
                {current ? (
                  <p className="text-[18px] font-semibold">
                    {current.title}
                    {current.duration ? <span className="ml-2 font-normal text-muted-foreground">{current.duration}</span> : null}
                  </p>
                ) : null}
              </div>
              <ul className="space-y-3">
                {videos.map((v) => (
                  <li key={v.id}>
                    <button
                      type="button"
                      onClick={() => setPlaying(v.id)}
                      aria-current={v.id === current?.id}
                      className={cn("flex w-full items-center gap-4 rounded-2xl border p-5 text-left", v.id === current?.id ? "border-forest bg-mint/70" : "border-line bg-white hover:border-sage")}
                    >
                      <Play className="size-5 shrink-0 fill-forest text-forest" aria-hidden />
                      <span>
                        <span className="block text-[18px] font-semibold">{v.title}</span>
                        {v.duration ? <span className="block text-[15px] text-muted-foreground">{v.duration}</span> : null}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="rounded-[24px] bg-white p-8 text-[17px] text-muted-foreground ring-1 ring-line">Videos are on their way. Meanwhile, the flowchart and questions cover the whole deal.</p>
          )
        ) : null}

        {tab === "flowchart" ? (
          <div className="space-y-6">
            <div className="space-y-8 rounded-[24px] bg-white p-6 ring-1 ring-line sm:p-8">
              <Flow
                title="Your own customer"
                steps={[
                  ["You", "Share your code", "you"],
                  ["Customer", `Orders and saves ${values.discount}`, "plain"],
                  ["FUYL", `Delivers, then waits out the ${values.holdDays}-day return window`, "plain"],
                  ["You earn", "Commission on each box they buy from your code, reorders too", "earn"],
                ]}
              />
              <Flow
                title="A visitor from FUYL"
                steps={[
                  ["Visitor", "Asks for a free consultation on fuyl.in", "plain"],
                  ["FUYL", "Confirms a slot that suits you", "plain"],
                  ["You", "Talk for 20 minutes and recommend what fits", "you"],
                  ["You earn", "A possible long-term customer, and commission on each box they buy from your code", "earn"],
                ]}
              />
            </div>
            {charts.map((c) => (
              <figure key={c.id} className="rounded-[24px] bg-white p-4 ring-1 ring-line sm:p-6">
                <figcaption className="mb-3 text-[18px] font-semibold">{c.title}</figcaption>
                {c.kind === "pdf" ? (
                  <a href={fileUrl(c)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-[16px] font-medium text-pine underline underline-offset-4">
                    <FileText className="size-5" aria-hidden /> Open the PDF
                  </a>
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={fileUrl(c)} alt={c.title} className="w-full rounded-xl" />
                )}
                {c.body ? <p className="mt-3 text-[16px] text-muted-foreground">{fill(c.body)}</p> : null}
              </figure>
            ))}
          </div>
        ) : null}

        {tab === "pictures" ? (
          <ol className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {(pictures.length
              ? pictures.map((p) => ({ key: p.id, title: p.title, body: fill(p.body), src: fileUrl(p) as string | null }))
              : [
                  { key: "1", title: "Copy your code", body: "It's at the top of your dashboard.", src: null },
                  { key: "2", title: "Send it to your customer", body: "WhatsApp, print it on a diet plan, or say it aloud.", src: null },
                  { key: "3", title: "They enter it at checkout", body: `${values.discount} comes off right away.`, src: null },
                  { key: "4", title: "Watch your earnings", body: "Each order adds your commission.", src: null },
                ]
            ).map((p, i) => (
              <li key={p.key}>
                {p.src ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.src} alt={p.title} className="aspect-[4/3] w-full rounded-[24px] bg-mint/60 object-cover" />
                ) : (
                  <div className="aspect-[4/3] w-full rounded-[24px] bg-mint/60" aria-hidden />
                )}
                <p className="mt-4 text-[20px] font-semibold">
                  {i + 1}. {p.title}
                </p>
                {p.body ? <p className="mt-1 text-[16px] text-muted-foreground">{p.body}</p> : null}
              </li>
            ))}
          </ol>
        ) : null}

        {tab === "questions" ? (
          <div className="rounded-[24px] bg-white px-6 py-2 ring-1 ring-line sm:px-8">
            {faqs.length ? (
              faqs.map((f) => (
                <details key={f.id} className="group border-b border-line py-5 last:border-0">
                  <summary className="flex cursor-pointer list-none items-center gap-3 text-[18px] font-semibold [&::-webkit-details-marker]:hidden">
                    <span className="text-[14px] transition-transform group-open:rotate-90" aria-hidden>
                      ▶
                    </span>
                    {f.title}
                  </summary>
                  <p className="mt-3 pl-7 text-[16px] leading-relaxed whitespace-pre-line text-muted-foreground">{fill(f.body)}</p>
                </details>
              ))
            ) : (
              <p className="py-6 text-[17px] text-muted-foreground">No questions yet.</p>
            )}
          </div>
        ) : null}
      </div>

      {whatsapp ? (
        <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
          <p className="text-[17px] text-muted-foreground">Still unsure? Talk to the FUYL team.</p>
          <a href={`https://wa.me/${whatsapp.replace(/\D/g, "")}`} target="_blank" rel="noreferrer" className="inline-flex h-14 items-center rounded-full border border-forest px-7 text-[17px] font-medium hover:bg-white">
            Message us on WhatsApp
          </a>
        </div>
      ) : null}
    </div>
  );
}
