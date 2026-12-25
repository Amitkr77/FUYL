"use client";

import { Camera, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useSafeTransition } from "@/components/use-action";
import { uploadPhoto } from "@/server/signup-actions";

/** Square-crop from the centre and shrink to 640px JPEG in the browser: small uploads, same look everywhere. */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const side = Math.min(bitmap.width, bitmap.height);
  const out = Math.min(640, side);
  const canvas = document.createElement("canvas");
  canvas.width = out;
  canvas.height = out;
  canvas.getContext("2d")!.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, out, out);
  bitmap.close();
  return (await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.86))) ?? file;
}

/** The profile photo: a round preview with Add or Change. `src` is where the current photo is served. */
export function PhotoField({ src, photoAt, editable = true }: { src: string; photoAt?: string; editable?: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [pending, start] = useSafeTransition();
  const shown = preview ?? (photoAt ? `${src}?v=${encodeURIComponent(photoAt)}` : null);

  const pick = (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return void toast.error("Choose a JPG, PNG or WebP photo.");
    start(async () => {
      const blob = await shrink(file);
      const fd = new FormData();
      fd.set("file", new File([blob], "photo.jpg", { type: blob.type || file.type }));
      const r = await uploadPhoto(fd);
      if (!r.ok) return void toast.error(r.error);
      setPreview(URL.createObjectURL(blob));
      toast.success(r.message ?? "Photo saved");
      router.refresh();
    });
  };

  return (
    <div className="mb-6 flex flex-wrap items-center gap-5">
      <div className="grid size-24 shrink-0 place-items-center overflow-hidden rounded-full border border-line bg-white/80">
        {shown ? (
          // eslint-disable-next-line @next/next/no-img-element -- a private, session-checked image
          <img src={shown} alt="Your profile photo" className="size-full object-cover" />
        ) : (
          <UserRound className="size-10 text-muted-foreground" aria-hidden />
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-2">
        <p className="text-[16px] font-semibold">
          Profile photo {shown ? null : <span className="font-normal text-muted-foreground">(required)</span>}
        </p>
        <p className="text-sm text-muted-foreground">A clear, recent photo of your face, on its own. JPG, PNG or WebP, up to 5 MB.</p>
        {editable ? (
          <>
            <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Profile photo" onChange={(e) => (pick(e.target.files?.[0]), (e.target.value = ""))} />
            <Button type="button" variant="outline" size="lg" disabled={pending} onClick={() => input.current?.click()} className="rounded-xl">
              <Camera className="size-4" aria-hidden />
              {pending ? "Uploading…" : shown ? "Change photo" : "Add a photo"}
            </Button>
          </>
        ) : null}
      </div>
    </div>
  );
}
