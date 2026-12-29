"use client";

import Link from "next/link";
import { ChevronDown, ChevronUp, Pencil, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useSafeTransition } from "@/components/use-action";
import type { GuideAudience, GuideItem } from "@/lib/domain/types";
import { GUIDE_TOKENS } from "@/lib/guide";
import { cn } from "@/lib/utils";
import { addGuideItem, addQuestion, addUploadedVideo, deleteGuideItem, moveGuideItem, setGuideLive, updateGuideItem, videoTicket } from "@/server/guide-actions";

const KIND_LABEL: Record<GuideItem["kind"], string> = { video: "Video", image: "Picture guide", flowchart: "Flowchart", pdf: "PDF", faq: "Question" };
const AUDIENCE_LABEL: Record<GuideAudience, string> = { all: "All experts", applicants: "Applicants only", active: "Approved experts only" };
const field = "h-12 w-full rounded-xl border border-line bg-white px-3 text-[15px] outline-none focus:border-forest/60";

function AudienceSelect({ value, onChange, id }: { value: GuideAudience; onChange: (v: GuideAudience) => void; id: string }) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value as GuideAudience)} className={field}>
      {(Object.keys(AUDIENCE_LABEL) as GuideAudience[]).map((k) => (
        <option key={k} value={k}>
          {AUDIENCE_LABEL[k]}
        </option>
      ))}
    </select>
  );
}

/** Add a video, picture, flowchart or PDF; big videos go straight to Cloudinary from the browser. */
function AddNew({ directVideo }: { directVideo: boolean }) {
  const [file, setFile] = useState<File | null>(null);
  const [youtube, setYoutube] = useState("");
  const [title, setTitle] = useState("");
  const [duration, setDuration] = useState("");
  const [body, setBody] = useState("");
  const [asFlowchart, setAsFlowchart] = useState(false);
  const [audience, setAudience] = useState<GuideAudience>("all");
  const [progress, setProgress] = useState<number | null>(null);
  const [pending, start] = useSafeTransition();
  const input = useRef<HTMLInputElement>(null);
  const isVideo = file?.type.startsWith("video/") ?? false;
  const isImage = file?.type.startsWith("image/") ?? false;

  const reset = () => {
    setFile(null);
    setYoutube("");
    setTitle("");
    setDuration("");
    setBody("");
    setAsFlowchart(false);
    if (input.current) input.current.value = "";
  };

  const uploadDirect = (f: File) =>
    new Promise<string>((resolve, reject) => {
      void videoTicket().then((t) => {
        if (!t.ok) return reject(new Error(t.error));
        const fd = new FormData();
        for (const [k, v] of Object.entries(t.fields)) fd.set(k, v);
        fd.set("file", f);
        const xhr = new XMLHttpRequest();
        xhr.open("POST", t.url);
        xhr.upload.onprogress = (e) => e.lengthComputable && setProgress(Math.round((e.loaded / e.total) * 100));
        xhr.onload = () => {
          try {
            const res = JSON.parse(xhr.responseText) as { secure_url?: string; error?: { message?: string } };
            if (xhr.status >= 200 && xhr.status < 300 && res.secure_url) resolve(res.secure_url);
            else reject(new Error(res.error?.message ?? "The upload failed."));
          } catch {
            reject(new Error("The upload failed."));
          }
        };
        xhr.onerror = () => reject(new Error("The upload failed. Check your connection and try again."));
        xhr.send(fd);
      }, reject);
    });

  const save = () =>
    start(async () => {
      if (file && isVideo && directVideo) {
        try {
          const url = await uploadDirect(file);
          const r = await addUploadedVideo({ url, title, duration, audience });
          setProgress(null);
          if (!r.ok) return void toast.error(r.error);
          toast.success(r.message ?? "Saved");
          reset();
        } catch (err) {
          setProgress(null);
          toast.error(err instanceof Error ? err.message : "The upload failed.");
        }
        return;
      }
      const fd = new FormData();
      if (file) fd.set("file", file);
      fd.set("youtubeUrl", youtube);
      fd.set("title", title);
      fd.set("duration", duration);
      fd.set("body", body);
      fd.set("audience", audience);
      fd.set("kind", asFlowchart ? "flowchart" : "");
      const r = await addGuideItem(fd);
      if (!r.ok) return void toast.error(r.error);
      toast.success(r.message ?? "Saved");
      reset();
    });

  return (
    <section className="h-fit rounded-[24px] bg-white p-6 ring-1 ring-line">
      <h2 className="text-[22px] font-medium">Add something new</h2>
      <label
        htmlFor="guide-file"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const f = e.dataTransfer.files[0];
          if (f) setFile(f);
        }}
        className="mt-5 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-sage/60 px-4 py-8 text-center hover:bg-sand"
      >
        <Upload className="size-6" aria-hidden />
        <span className="mt-2 text-[17px] font-medium">{file ? file.name : "Drop a file or browse"}</span>
        <span className="text-[14px] text-muted-foreground">Video, image, flowchart or PDF</span>
        <input
          ref={input}
          id="guide-file"
          type="file"
          accept="video/mp4,video/quicktime,video/webm,image/jpeg,image/png,image/webp,application/pdf"
          className="sr-only"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
      </label>
      {isImage ? (
        <label className="mt-3 flex items-center gap-2 text-[15px]">
          <input type="checkbox" checked={asFlowchart} onChange={(e) => setAsFlowchart(e.target.checked)} className="size-4" />
          It&apos;s a flowchart (shows on the Flowchart tab instead of the picture guide)
        </label>
      ) : null}
      <div className="mt-5 space-y-4">
        <div>
          <label htmlFor="guide-youtube" className="mb-1.5 block text-[15px] font-semibold">
            Or paste a YouTube link
          </label>
          <input id="guide-youtube" value={youtube} disabled={Boolean(file)} onChange={(e) => setYoutube(e.target.value)} placeholder="https://" className={field} />
        </div>
        <div>
          <label htmlFor="guide-title" className="mb-1.5 block text-[15px] font-semibold">
            Title experts will see
          </label>
          <input id="guide-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} className={field} />
        </div>
        {isVideo || youtube ? (
          <div>
            <label htmlFor="guide-duration" className="mb-1.5 block text-[15px] font-semibold">
              Length <span className="font-normal text-muted-foreground">(optional, e.g. 90 seconds)</span>
            </label>
            <input id="guide-duration" value={duration} onChange={(e) => setDuration(e.target.value)} maxLength={30} className={field} />
          </div>
        ) : null}
        {file && !isVideo ? (
          <div>
            <label htmlFor="guide-body" className="mb-1.5 block text-[15px] font-semibold">
              Caption <span className="font-normal text-muted-foreground">(optional)</span>
            </label>
            <input id="guide-body" value={body} onChange={(e) => setBody(e.target.value)} maxLength={300} className={field} />
          </div>
        ) : null}
        <div>
          <label htmlFor="guide-audience" className="mb-1.5 block text-[15px] font-semibold">
            Who sees it
          </label>
          <AudienceSelect id="guide-audience" value={audience} onChange={setAudience} />
        </div>
        {isVideo && !directVideo ? <p className="text-[14px] text-ember-ink">Large video uploads need Cloudinary, which isn&apos;t set up here: this one goes through the app, so keep it small, or paste a YouTube link.</p> : null}
        <Button size="xl" className="h-14 w-full rounded-full text-[17px]" disabled={pending || (!file && !youtube.trim()) || title.trim().length < 2} onClick={save}>
          {progress !== null ? `Uploading… ${progress}%` : pending ? "Saving…" : "Save as draft"}
        </Button>
      </div>
    </section>
  );
}

function Row({ item, first, last }: { item: GuideItem; first: boolean; last: boolean }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(item.title);
  const [duration, setDuration] = useState(item.duration ?? "");
  const [body, setBody] = useState(item.body ?? "");
  const [audience, setAudience] = useState<GuideAudience>(item.audience);
  const [pending, start] = useSafeTransition();
  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) return void toast.error(r.error ?? "Something went wrong");
      if (r.message) toast.success(r.message);
    });
  const faq = item.kind === "faq";
  const meta = [KIND_LABEL[item.kind], item.duration, item.audience !== "all" ? AUDIENCE_LABEL[item.audience] : null].filter(Boolean).join(", ");

  return (
    <li className="border-b border-line py-5 last:border-0">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[18px] font-semibold">{item.title}</p>
          <p className="text-[14px] text-muted-foreground">{meta}</p>
          {!editing && faq && item.body ? <p className="mt-1 line-clamp-2 text-[14px] text-muted-foreground">{item.body}</p> : null}
        </div>
        <div className="flex items-center gap-2">
          <button type="button" aria-label={`Move ${item.title} up`} disabled={pending || first} onClick={() => run(() => moveGuideItem(item.id, "up"))} className="grid size-11 place-items-center rounded-xl border border-line bg-white disabled:opacity-40">
            <ChevronUp className="size-4" aria-hidden />
          </button>
          <button type="button" aria-label={`Move ${item.title} down`} disabled={pending || last} onClick={() => run(() => moveGuideItem(item.id, "down"))} className="grid size-11 place-items-center rounded-xl border border-line bg-white disabled:opacity-40">
            <ChevronDown className="size-4" aria-hidden />
          </button>
          <button type="button" aria-label={`Edit ${item.title}`} onClick={() => setEditing((x) => !x)} className="grid size-11 place-items-center rounded-xl border border-line bg-white">
            <Pencil className="size-4" aria-hidden />
          </button>
          <button
            type="button"
            aria-label={`Remove ${item.title}`}
            disabled={pending}
            onClick={() => window.confirm(`Remove “${item.title}”? Experts stop seeing it.`) && run(() => deleteGuideItem(item.id))}
            className="grid size-11 place-items-center rounded-xl border border-line bg-white"
          >
            <Trash2 className="size-4" aria-hidden />
          </button>
          <button
            type="button"
            disabled={pending}
            aria-pressed={item.live}
            title={item.live ? "Experts see it. Click to put it back to draft." : "A draft: experts don't see it. Click to make it live."}
            onClick={() => run(() => setGuideLive(item.id, !item.live))}
            className={cn("h-11 min-w-24 rounded-full px-5 text-[16px] font-semibold", item.live ? "bg-forest text-white" : "border border-forest bg-white")}
          >
            {item.live ? "Live" : "Draft"}
          </button>
        </div>
      </div>
      {editing ? (
        <div className="mt-4 grid gap-3 rounded-2xl bg-sand p-4 md:grid-cols-2">
          <input aria-label="Title" value={title} onChange={(e) => setTitle(e.target.value)} className={cn(field, "md:col-span-2")} />
          {item.kind === "video" ? <input aria-label="Length" placeholder="Length, e.g. 90 seconds" value={duration} onChange={(e) => setDuration(e.target.value)} className={field} /> : null}
          {!faq ? <AudienceSelect id={`aud-${item.id}`} value={audience} onChange={setAudience} /> : null}
          {item.kind !== "video" ? (
            <textarea aria-label={faq ? "Answer" : "Caption"} placeholder={faq ? "The answer" : "Caption"} value={body} onChange={(e) => setBody(e.target.value)} rows={faq ? 5 : 2} className="rounded-xl border border-line bg-white p-3 text-[15px] md:col-span-2" />
          ) : null}
          <div className="flex gap-3 md:col-span-2">
            <Button
              className="rounded-xl"
              disabled={pending}
              onClick={() =>
                run(async () => {
                  const r = await updateGuideItem(item.id, { title, duration, body, audience });
                  if (r.ok) setEditing(false);
                  return r;
                })
              }
            >
              Save
            </Button>
            <Button variant="ghost" className="rounded-xl" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}
    </li>
  );
}

function AddQuestion() {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [pending, start] = useSafeTransition();
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-4 text-[15px] font-medium text-pine hover:underline">
        + Add a question
      </button>
    );
  return (
    <div className="mt-4 space-y-3 rounded-2xl bg-sand p-4">
      <input aria-label="Question" placeholder="The question" value={title} onChange={(e) => setTitle(e.target.value)} className={field} />
      <textarea aria-label="Answer" placeholder="The answer" value={body} onChange={(e) => setBody(e.target.value)} rows={4} className="w-full rounded-xl border border-line bg-white p-3 text-[15px]" />
      <div className="flex gap-3">
        <Button
          className="rounded-xl"
          disabled={pending || title.trim().length < 2 || !body.trim()}
          onClick={() =>
            start(async () => {
              const r = await addQuestion({ title, body });
              if (!r.ok) return void toast.error(r.error);
              toast.success(r.message ?? "Added");
              setTitle("");
              setBody("");
              setOpen(false);
            })
          }
        >
          Add question
        </Button>
        <Button variant="ghost" className="rounded-xl" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

export function GuideAdmin({ items, directVideo, whatsapp }: { items: GuideItem[]; directVideo: boolean; whatsapp?: string }) {
  const media = items.filter((i) => i.kind !== "faq");
  const faqs = items.filter((i) => i.kind === "faq");
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[15px] text-muted-foreground">
          {whatsapp ? `“Message us on WhatsApp” opens ${whatsapp}.` : "“Message us on WhatsApp” is hidden until a number is set."}{" "}
          <Link href="/admin/settings" className="font-medium text-pine underline underline-offset-4">
            Change it in Settings
          </Link>
        </p>
        <Link href="/join/how-it-works" target="_blank" className="text-[16px] font-medium text-pine underline underline-offset-4">
          Preview as an expert
        </Link>
      </div>
      <div className="grid gap-6 lg:grid-cols-[400px_minmax(0,1fr)]">
        <AddNew directVideo={directVideo} />
        <div className="space-y-6">
          <section className="rounded-[24px] bg-white p-6 ring-1 ring-line">
            <h2 className="border-b border-line pb-4 text-[22px] font-medium">In the portal</h2>
            {media.length ? (
              <ul>
                {media.map((i, k) => (
                  <Row key={i.id} item={i} first={k === 0} last={k === media.length - 1} />
                ))}
              </ul>
            ) : (
              <p className="py-6 text-[15px] text-muted-foreground">Nothing yet. Videos, pictures and flowcharts you add appear here as drafts. The built-in flowchart always shows.</p>
            )}
          </section>
          <section className="rounded-[24px] bg-white p-6 ring-1 ring-line">
            <h2 className="border-b border-line pb-4 text-[22px] font-medium">Questions</h2>
            <p className="pt-3 text-[14px] text-muted-foreground">
              Answers can use {GUIDE_TOKENS.map((t) => `{${t}}`).join(", ")}: each expert sees their own numbers.
            </p>
            <ul>
              {faqs.map((i, k) => (
                <Row key={i.id} item={i} first={k === 0} last={k === faqs.length - 1} />
              ))}
            </ul>
            <AddQuestion />
          </section>
        </div>
      </div>
    </div>
  );
}
