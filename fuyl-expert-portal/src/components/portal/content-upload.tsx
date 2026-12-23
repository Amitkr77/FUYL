"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { useAction } from "@/components/use-action";
import type { ContentItem } from "@/lib/domain/types";
import { CONTENT_TAGS } from "@/lib/content";
import { CONTENT_LIMIT_MB } from "@/lib/limits";
import { submitContent } from "@/server/content-actions";

const field = "w-full rounded-xl border border-line bg-white/70 px-3 text-[16px]";

const TYPES: [ContentItem["type"], string][] = [
  ["video", "Video / Reel"],
  ["image", "Image"],
  ["carousel", "Carousel (PDF)"],
  ["article", "Article"],
  ["tip", "Quick tip"],
  ["testimonial", "Customer testimonial"],
];

/** Upload new content, or (with `item`) re-submit content FUYL sent back for changes. */
export function ContentUpload({ item }: { item?: ContentItem }) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<string>(item?.type ?? "video");
  const isVideo = type === "video";
  const { pending, run } = useAction();
  return (
    <>
      {item ? (
        <Button type="button" size="sm" onClick={() => setOpen(true)}>
          Update and resubmit
        </Button>
      ) : (
        <Button type="button" size="xl" className="h-14 rounded-2xl px-7 text-[17px]" onClick={() => setOpen(true)}>
          Upload content
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{item ? "Update your content" : "Upload content"}</DialogTitle>
            <DialogDescription>FUYL checks every piece for health claims before using it. You&apos;ll get an email when it&apos;s reviewed.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              const f = fd.get("file");
              if (f instanceof File && f.size > CONTENT_LIMIT_MB * 1024 * 1024) {
                toast.error(`That file is ${(f.size / 1024 / 1024).toFixed(1)} MB. Files can be up to ${CONTENT_LIMIT_MB} MB; for longer videos, add a link instead.`);
                return;
              }
              run(() => submitContent(fd), () => setOpen(false));
            }}
          >
            {item ? <input type="hidden" name="replaces" value={item.id} /> : null}
            <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
              <label className="text-[15px]">
                <span className="mb-1 block font-medium">Type</span>
                <select name="type" value={type} onChange={(e) => setType(e.target.value)} className={`${field} h-12`}>
                  {TYPES.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-[15px]">
                <span className="mb-1 block font-medium">Title</span>
                <input name="title" defaultValue={item?.title} required minLength={3} maxLength={120} className={`${field} h-12`} />
              </label>
            </div>
            <label className="block text-[15px]">
              <span className="mb-1 block font-medium">Caption or text</span>
              <textarea name="caption" defaultValue={item?.caption} rows={4} maxLength={2200} className={`${field} py-2`} />
            </label>
            {isVideo ? (
              <>
                <label className="block text-[15px]">
                  <span className="mb-1 block font-medium">{isVideo ? "Google Drive link to the video" : "Or a link (Instagram, YouTube, Drive)"}</span>
                  <input name="link" type="url" defaultValue={item?.link} placeholder={isVideo ? "https://drive.google.com/file/d/…" : "https://"} className={`${field} h-12`} />
                  {isVideo ? (
                    <span className="mt-1 block text-[13px] text-muted-foreground">
                      In Google Drive: right-click the video, choose Share, set General access to &quot;Anyone with the link&quot;, then Copy link. FUYL can&apos;t review it otherwise.
                    </span>
                  ) : null}
                </label>
                <label className="block text-[15px]">
                  <span className="mb-1 block font-medium">{isVideo ? "Or upload a short clip" : "File"}</span>
                  <input name="file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf,video/mp4,video/quicktime,video/webm" className="block w-full text-[15px]" />
                  <span className="mt-1 block text-[13px] text-muted-foreground">
                    {isVideo ? `Only for clips up to ${CONTENT_LIMIT_MB} MB; for anything longer, share a Drive link.` : `Image, PDF or video up to ${CONTENT_LIMIT_MB} MB.`}
                    {item?.file ? ` Leave empty to keep ${item.file.filename}.` : ""}
                  </span>
                </label>
              </>
            ) : (
              <>
                <label className="block text-[15px]">
                  <span className="mb-1 block font-medium">{isVideo ? "Or upload a short clip" : "File"}</span>
                  <input name="file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf,video/mp4,video/quicktime,video/webm" className="block w-full text-[15px]" />
                  <span className="mt-1 block text-[13px] text-muted-foreground">
                    {isVideo ? `Only for clips up to ${CONTENT_LIMIT_MB} MB; for anything longer, share a Drive link.` : `Image, PDF or video up to ${CONTENT_LIMIT_MB} MB.`}
                    {item?.file ? ` Leave empty to keep ${item.file.filename}.` : ""}
                  </span>
                </label>
                <label className="block text-[15px]">
                  <span className="mb-1 block font-medium">{isVideo ? "Google Drive link to the video" : "Or a link (Instagram, YouTube, Drive)"}</span>
                  <input name="link" type="url" defaultValue={item?.link} placeholder={isVideo ? "https://drive.google.com/file/d/…" : "https://"} className={`${field} h-12`} />
                  {isVideo ? (
                    <span className="mt-1 block text-[13px] text-muted-foreground">
                      In Google Drive: right-click the video, choose Share, set General access to &quot;Anyone with the link&quot;, then Copy link. FUYL can&apos;t review it otherwise.
                    </span>
                  ) : null}
                </label>
              </>
            )}
            <fieldset>
              <legend className="mb-1 text-[15px] font-medium">Topics (up to 5)</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {CONTENT_TAGS.map((t) => (
                  <label key={t} className="flex items-center gap-2 text-[15px]">
                    <input type="checkbox" name="tags" value={t} defaultChecked={item?.tags.includes(t)} />
                    {t}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="mb-1 text-[15px] font-medium">FUYL may use it on</legend>
              <div className="flex flex-wrap gap-4">
                {(
                  [
                    ["website", "fuyl.in"],
                    ["instagram", "FUYL Instagram"],
                    ["ads", "Paid ads"],
                  ] as const
                ).map(([k, l]) => (
                  <label key={k} className="flex items-center gap-2 text-[15px]">
                    <input type="checkbox" name={k} defaultChecked={item ? item.permissions[k] : k !== "ads"} />
                    {l}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="flex items-start gap-2 rounded-xl bg-sand p-3 text-[14px]">
              <input type="checkbox" name="declaration" required className="mt-1" />
              This is my own work; anyone shown has agreed to it being used; it makes no claim that a product treats, cures or prevents a disease; and I say that I earn
              commission when I talk about FUYL.
            </label>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Uploading…" : "Send for review"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
