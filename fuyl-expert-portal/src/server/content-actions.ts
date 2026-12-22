"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { CONTENT_TAGS } from "@/lib/content";
import { CONTENT_LIMIT_MB } from "@/lib/limits";
import type { ActionResult } from "./actions";
import { audit } from "./audit";
import { newId } from "./crypto";
import { connectDB } from "./db";
import { deleteFile, MAX_CONTENT_BYTES, putFile, sniffMedia, type StoredFile } from "./files";
import { ContentModel } from "./models";
import { rateLimitShared, requestMeta } from "./rate-limit";
import { requireActiveExpert } from "./session";

const contentSchema = z.object({
  type: z.enum(["video", "image", "carousel", "article", "tip", "testimonial"]),
  title: z.string().trim().min(3, "Give it a title.").max(120),
  caption: z.string().trim().max(2200),
  link: z.union([z.literal(""), z.url({ protocol: /^https$/, error: "Links must start with https://" })]),
  tags: z.array(z.enum(CONTENT_TAGS as [string, ...string[]])).max(5),
  website: z.boolean(),
  instagram: z.boolean(),
  ads: z.boolean(),
  declaration: z.literal(true, { error: "Confirm the declaration to submit." }),
  replaces: z.string().optional(),
});

/**
 * An expert submits content for FUYL to review: a file (image, PDF or short
 * video) or a link, with where FUYL may use it. `replaces` re-submits an item
 * FUYL sent back for changes.
 */
export async function submitContent(form: FormData): Promise<ActionResult> {
  const e = await requireActiveExpert();
  if (!(await rateLimitShared(`content:${e.id}`, 20, 60 * 60_000)).ok) return { ok: false, error: "Too many uploads. Please try again later." };
  const p = contentSchema.safeParse({
    type: form.get("type"),
    title: form.get("title") ?? "",
    caption: form.get("caption") ?? "",
    link: String(form.get("link") ?? "").trim(),
    tags: form.getAll("tags"),
    website: form.get("website") === "on",
    instagram: form.get("instagram") === "on",
    ads: form.get("ads") === "on",
    declaration: form.get("declaration") === "on",
    replaces: form.get("replaces") || undefined,
  });
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the form." };
  const v = p.data;
  if (!v.website && !v.instagram && !v.ads) return { ok: false, error: "Choose at least one place FUYL may use it." };

  const file = form.get("file");
  const hasFile = file instanceof File && file.size > 0;

  await connectDB();
  let previous: { _id: string; file?: StoredFile & { filename?: string } } | null = null;
  if (v.replaces) {
    previous = await ContentModel.findOne({ _id: v.replaces, expertId: e.id, status: "changes_requested" }).lean<{ _id: string; file?: StoredFile & { filename?: string } }>();
    if (!previous) return { ok: false, error: "Only content FUYL sent back for changes can be updated." };
  } else if ((await ContentModel.countDocuments({ expertId: e.id, status: { $in: ["submitted", "in_review"] } })) >= 20) {
    return { ok: false, error: "You have 20 items waiting for review. Please wait for FUYL to catch up." };
  }
  // A re-submission with no new file keeps the one already uploaded ("Leave empty to keep …").
  const keepsFile = Boolean(previous?.file?.filename) && !hasFile;
  if (!hasFile && !keepsFile && !v.link && v.type !== "tip") return { ok: false, error: "Attach a file or add a link." };
  if (v.type === "tip" && !hasFile && !keepsFile && !v.link && v.caption.length < 20) return { ok: false, error: "Write the tip in the caption." };

  let stored: (StoredFile & { filename: string; contentType: string; size: number }) | undefined;
  if (hasFile) {
    if (file.size > MAX_CONTENT_BYTES) return { ok: false, error: `Files can be up to ${CONTENT_LIMIT_MB} MB. For videos, share a Google Drive link instead (set to "Anyone with the link").` };
    const data = Buffer.from(await file.arrayBuffer());
    const contentType = sniffMedia(data.subarray(0, 16));
    if (!contentType) return { ok: false, error: "Upload a JPG, PNG, WebP, PDF, MP4, MOV or WebM file." };
    const filename = file.name.replace(/[^\w.\- ]+/g, "_").slice(0, 100) || "content";
    try {
      stored = { ...(await putFile(data, filename, contentType, { expertId: e.id, kind: "content" })), filename, contentType, size: file.size };
    } catch (err) {
      console.error("[files] upload failed", err);
      return { ok: false, error: "The upload didn't go through. Please try again." };
    }
  }

  const doc = {
    expertId: e.id,
    type: v.type,
    title: v.title,
    caption: v.caption,
    tags: v.tags,
    link: v.link || undefined,
    permissions: { website: v.website, instagram: v.instagram, ads: v.ads },
    declaration: true,
    status: "submitted",
    submittedAt: new Date(),
  };
  const { ip } = await requestMeta();
  if (previous) {
    const keepFile = !stored && previous.file;
    await ContentModel.updateOne(
      { _id: previous._id },
      { $set: { ...doc, ...(stored ? { file: stored } : {}) }, $unset: { checklist: 1, reviewedBy: 1, reviewedAt: 1, ...(keepFile || stored ? {} : { file: 1 }) } },
    );
    if (stored && previous.file) await deleteFile(previous.file);
    await audit({ actor: e.id, action: "content.resubmitted", object: previous._id, after: { title: v.title, file: stored?.filename }, ip });
  } else {
    const id = newId("cnt");
    await ContentModel.create({ _id: id, ...doc, file: stored });
    await audit({ actor: e.id, action: "content.submitted", object: id, after: { title: v.title, type: v.type, file: stored?.filename }, ip });
  }
  revalidatePath("/content");
  return { ok: true, message: "Sent to FUYL for review" };
}
