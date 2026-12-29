import "server-only";
import mongoose from "mongoose";
import { Readable } from "node:stream";
import { CONTENT_LIMIT_MB, DOC_LIMIT_MB } from "@/lib/limits";
import { cloudDelete, cloudDownload, cloudinaryConfigured, cloudUpload, type CloudRef } from "./cloudinary";
import { randomToken } from "./crypto";
import { connectDB } from "./db";

/**
 * Private storage for uploaded documents and content. New files go to
 * Cloudinary when CLOUDINARY_URL is set (as private "authenticated" assets),
 * otherwise to MongoDB GridFS (bucket "expert_files"). Files stored either way
 * keep working. Nothing is publicly reachable; files are served only through
 * the session-checked routes.
 */

/** Where a file lives: a GridFS id (older and local files) or a Cloudinary asset. */
export interface StoredFile {
  fileId?: mongoose.Types.ObjectId;
  storage?: CloudRef;
}
export const MAX_FILE_BYTES = DOC_LIMIT_MB * 1024 * 1024;
/** Expert content can be a short video. */
export const MAX_CONTENT_BYTES = CONTENT_LIMIT_MB * 1024 * 1024;

async function bucket() {
  const conn = await connectDB();
  return new mongoose.mongo.GridFSBucket(conn.connection.db!, { bucketName: "expert_files" });
}

/** Content type from the file's first bytes; the browser's claim isn't trusted. */
export function sniffType(head: Uint8Array): "application/pdf" | "image/jpeg" | "image/png" | "image/webp" | null {
  const b = (i: number) => head[i];
  if (b(0) === 0x25 && b(1) === 0x50 && b(2) === 0x44 && b(3) === 0x46) return "application/pdf";
  if (b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff) return "image/jpeg";
  if (b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4e && b(3) === 0x47) return "image/png";
  if (b(0) === 0x52 && b(1) === 0x49 && b(2) === 0x46 && b(3) === 0x46 && b(8) === 0x57 && b(9) === 0x45 && b(10) === 0x42 && b(11) === 0x50) return "image/webp";
  return null;
}

/** Content uploads: the document types plus MP4/MOV and WebM video. */
export function sniffMedia(head: Uint8Array): ReturnType<typeof sniffType> | "video/mp4" | "video/quicktime" | "video/webm" {
  const doc = sniffType(head);
  if (doc) return doc;
  const ascii = (from: number, to: number) => String.fromCharCode(...head.subarray(from, to));
  if (ascii(4, 8) === "ftyp") return ascii(8, 10) === "qt" ? "video/quicktime" : "video/mp4";
  if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return "video/webm";
  return null;
}

/** Store a file; returns the fields to save on the document or content record. */
export async function putFile(data: Buffer, filename: string, contentType: string, metadata: { expertId: string; kind: "document" | "content" | "photo" | "guide" }): Promise<StoredFile> {
  if (cloudinaryConfigured()) {
    // The public id carries no name or document type: only the expert id and a random part.
    return { storage: await cloudUpload(data, contentType, `fuyl-expert/${metadata.kind}s/${metadata.expertId}/${randomToken(12)}`) };
  }
  return { fileId: await putGridFs(data, filename, contentType, metadata) };
}

export async function putGridFs(data: Buffer, filename: string, contentType: string, metadata: Record<string, string>) {
  const b = await bucket();
  const upload = b.openUploadStream(filename, { metadata: { ...metadata, contentType } });
  await new Promise<void>((resolve, reject) => {
    Readable.from(data).pipe(upload).on("finish", () => resolve()).on("error", reject);
  });
  return upload.id as mongoose.Types.ObjectId;
}

export async function readFile(ref: StoredFile): Promise<Buffer> {
  if (ref.storage?.provider === "cloudinary") return cloudDownload(ref.storage);
  if (!ref.fileId) throw new Error("File has no storage reference");
  const b = await bucket();
  const chunks: Buffer[] = [];
  for await (const chunk of b.openDownloadStream(ref.fileId)) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

/** Best effort: a file that can't be deleted is logged, never blocks the user. */
export async function deleteFile(ref: StoredFile | undefined) {
  if (!ref) return;
  if (ref.storage?.provider === "cloudinary") {
    await cloudDelete(ref.storage).catch((err) => console.error("[files] Cloudinary delete failed", ref.storage?.publicId, err));
    return;
  }
  if (!ref.fileId) return;
  const b = await bucket();
  await b.delete(ref.fileId).catch(() => undefined);
}
