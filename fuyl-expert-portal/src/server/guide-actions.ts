"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { AdminUser, GuideKind } from "@/lib/domain/types";
import { youtubeEmbed } from "@/lib/guide";
import type { ActionResult } from "./actions";
import { adminFor } from "./admin-session";
import { audit } from "./audit";
import { isOurVideoUrl, videoUploadTicket } from "./cloudinary";
import { newId, randomToken } from "./crypto";
import { connectDB } from "./db";
import { deleteFile, MAX_CONTENT_BYTES, MAX_FILE_BYTES, putFile, sniffMedia, type StoredFile } from "./files";
import { GuideItemModel } from "./models";
import { requestMeta } from "./rate-limit";

/** Admin → How it works. Every action checks the admin session and writes the audit log. */

const ok = (message?: string): ActionResult => {
  revalidatePath("/admin/how-it-works");
  revalidatePath("/join/how-it-works");
  return { ok: true, message };
};
const fail = (error: string): ActionResult => ({ ok: false, error });

async function guard(): Promise<AdminUser | ActionResult> {
  const a = await adminFor("admin");
  if ("error" in a) return fail(a.error);
  await connectDB();
  return a;
}
const isAdmin = (a: AdminUser | ActionResult): a is AdminUser => "role" in a;

const base = z.object({
  title: z.string().trim().min(2, "Give it a title experts will see.").max(120),
  duration: z.string().trim().max(30).optional(),
  body: z.string().trim().max(2000).optional(),
  audience: z.enum(["all", "applicants", "active"]),
});

async function nextOrder(): Promise<number> {
  const last = await GuideItemModel.findOne({ kind: { $ne: "faq" } }, { order: 1 }).sort({ order: -1 }).lean<{ order?: number }>();
  return (last?.order ?? 0) + 1;
}

/** An uploaded image, flowchart or PDF (or, where Cloudinary isn't set up, a small video), or a YouTube link. Saved as a draft. */
export async function addGuideItem(form: FormData): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  const p = base.safeParse({ title: form.get("title"), duration: form.get("duration") || undefined, body: form.get("body") || undefined, audience: form.get("audience") || "all" });
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the details.");
  const youtube = String(form.get("youtubeUrl") ?? "").trim();
  const file = form.get("file");
  const id = newId("gde");
  let kind: GuideKind;
  let stored: (StoredFile & { contentType: string; size: number; filename: string }) | undefined;

  if (file instanceof File && file.size > 0) {
    const data = Buffer.from(await file.arrayBuffer());
    const contentType = sniffMedia(data.subarray(0, 16));
    if (!contentType) return fail("Upload an image (JPG, PNG, WebP), a PDF or a video (MP4, MOV, WebM).");
    const video = contentType.startsWith("video/");
    if (file.size > (video ? MAX_CONTENT_BYTES : MAX_FILE_BYTES)) return fail(`That file is too large. Keep it under ${Math.floor((video ? MAX_CONTENT_BYTES : MAX_FILE_BYTES) / 1024 / 1024)} MB${video ? ", or use Upload a video" : ""}.`);
    const requested = String(form.get("kind") ?? "");
    kind = video ? "video" : contentType === "application/pdf" ? "pdf" : requested === "flowchart" ? "flowchart" : "image";
    const filename = file.name.slice(0, 120) || "file";
    stored = { ...(await putFile(data, filename, contentType, { expertId: "guide", kind: "guide" })), contentType, size: file.size, filename };
  } else if (youtube) {
    if (!youtubeEmbed(youtube)) return fail("That doesn't look like a YouTube video link.");
    kind = "video";
  } else {
    return fail("Choose a file, or paste a YouTube link.");
  }

  await GuideItemModel.create({
    _id: id,
    kind,
    ...p.data,
    ...(youtube && !stored ? { youtubeUrl: youtube } : {}),
    ...(stored ? { file: stored, contentType: stored.contentType } : {}),
    order: await nextOrder(),
    live: false,
    updatedBy: a.id,
  });
  const { ip } = await requestMeta();
  await audit({ actor: a.id, action: "guide.added", object: id, after: { kind, title: p.data.title, audience: p.data.audience }, ip });
  return ok("Saved as a draft. Make it live when it's ready.");
}

/** Step 1 of a large video: a signed form for the browser to send the file to Cloudinary itself. */
export async function videoTicket(): Promise<{ ok: true; url: string; fields: Record<string, string> } | { ok: false; error: string }> {
  const a = await guard();
  if (!isAdmin(a)) return a as { ok: false; error: string };
  const t = videoUploadTicket(`fuyl-expert/guide/${randomToken(16)}`);
  return t ? { ok: true, ...t } : { ok: false, error: "Video uploads need Cloudinary, which isn't set up here. Paste a YouTube link instead." };
}

/** Step 2: record the uploaded video as a draft. */
export async function addUploadedVideo(input: { url: string; title: string; duration?: string; audience: string }): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  const p = base.safeParse({ title: input.title, duration: input.duration || undefined, audience: input.audience || "all" });
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the details.");
  if (!isOurVideoUrl(input.url)) return fail("That upload didn't come back from FUYL's video storage. Please try again.");
  const id = newId("gde");
  await GuideItemModel.create({ _id: id, kind: "video", ...p.data, videoUrl: input.url, order: await nextOrder(), live: false, updatedBy: a.id });
  const { ip } = await requestMeta();
  await audit({ actor: a.id, action: "guide.added", object: id, after: { kind: "video", title: p.data.title }, ip });
  return ok("Video saved as a draft. Make it live when it's ready.");
}

export async function updateGuideItem(id: string, input: { title: string; duration?: string; body?: string; audience: string }): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  const p = base.safeParse({ title: input.title, duration: input.duration || undefined, body: input.body || undefined, audience: input.audience || "all" });
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the details.");
  const before = await GuideItemModel.findById(id).lean();
  if (!before) return fail("That item was removed.");
  await GuideItemModel.updateOne({ _id: id }, { $set: { ...p.data, updatedBy: a.id }, $unset: { ...(p.data.duration ? {} : { duration: 1 }), ...(p.data.body ? {} : { body: 1 }) } });
  const { ip } = await requestMeta();
  await audit({ actor: a.id, action: "guide.edited", object: id, before: { title: before.title, body: before.body, audience: before.audience }, after: p.data, ip });
  return ok("Saved.");
}

/** A question and its answer for the Questions tab; new ones start live. */
export async function addQuestion(input: { title: string; body: string }): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  const p = base.safeParse({ title: input.title, body: input.body, audience: "all" });
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the question.");
  if (!p.data.body) return fail("Write the answer too.");
  const last = await GuideItemModel.findOne({ kind: "faq" }, { order: 1 }).sort({ order: -1 }).lean<{ order?: number }>();
  const id = newId("gde");
  await GuideItemModel.create({ _id: id, kind: "faq", ...p.data, order: (last?.order ?? 100) + 1, live: true, updatedBy: a.id });
  const { ip } = await requestMeta();
  await audit({ actor: a.id, action: "guide.added", object: id, after: { kind: "faq", title: p.data.title }, ip });
  return ok("Question added.");
}

export async function setGuideLive(id: string, live: boolean): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  const r = await GuideItemModel.updateOne({ _id: id }, { $set: { live, updatedBy: a.id } });
  if (!r.matchedCount) return fail("That item was removed.");
  const { ip } = await requestMeta();
  await audit({ actor: a.id, action: live ? "guide.published" : "guide.unpublished", object: id, ip });
  return ok(live ? "Live in the expert portal." : "Back to draft: experts no longer see it.");
}

/** Swap with the neighbour above or below, within the same tab (questions move among questions). */
export async function moveGuideItem(id: string, dir: "up" | "down"): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  const item = await GuideItemModel.findById(id, { order: 1, kind: 1 }).lean<{ _id: string; order: number; kind: string }>();
  if (!item) return fail("That item was removed.");
  const sameTab = item.kind === "faq" ? { kind: "faq" } : { kind: { $ne: "faq" } };
  const other = await GuideItemModel.findOne({ ...sameTab, _id: { $ne: id }, order: dir === "up" ? { $lte: item.order } : { $gte: item.order } })
    .sort({ order: dir === "up" ? -1 : 1, createdAt: dir === "up" ? -1 : 1 })
    .lean<{ _id: string; order: number }>();
  if (!other) return ok();
  const [o1, o2] = other.order === item.order ? (dir === "up" ? [item.order - 1, item.order] : [item.order + 1, item.order]) : [other.order, item.order];
  await GuideItemModel.updateOne({ _id: id }, { $set: { order: o1 } });
  await GuideItemModel.updateOne({ _id: other._id }, { $set: { order: o2 } });
  return ok();
}

export async function deleteGuideItem(id: string): Promise<ActionResult> {
  const a = await guard();
  if (!isAdmin(a)) return a;
  const item = await GuideItemModel.findById(id).select("+file").lean<{ title?: string; kind?: string; file?: StoredFile }>();
  if (!item) return ok();
  await GuideItemModel.deleteOne({ _id: id });
  if (item.file) await deleteFile(item.file).catch(() => undefined);
  const { ip } = await requestMeta();
  await audit({ actor: a.id, action: "guide.deleted", object: id, before: { title: item.title, kind: item.kind }, ip });
  return ok("Removed.");
}
