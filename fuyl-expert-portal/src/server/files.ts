import "server-only";
import mongoose from "mongoose";
import { Readable } from "node:stream";
import { CONTENT_LIMIT_MB, DOC_LIMIT_MB } from "@/lib/limits";
import { connectDB } from "./db";

/**
 * Private document storage in MongoDB GridFS (bucket "expert_files").
 * Nothing here is publicly reachable; files are served only through the
 * session-checked route /api/documents/[id].
 */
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

export async function putFile(data: Buffer, filename: string, contentType: string, metadata: Record<string, string>) {
  const b = await bucket();
  const upload = b.openUploadStream(filename, { metadata: { ...metadata, contentType } });
  await new Promise<void>((resolve, reject) => {
    Readable.from(data).pipe(upload).on("finish", () => resolve()).on("error", reject);
  });
  return upload.id as mongoose.Types.ObjectId;
}

export async function readFile(fileId: mongoose.Types.ObjectId): Promise<Buffer> {
  const b = await bucket();
  const chunks: Buffer[] = [];
  for await (const chunk of b.openDownloadStream(fileId)) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

export async function deleteFile(fileId: mongoose.Types.ObjectId) {
  const b = await bucket();
  await b.delete(fileId).catch(() => undefined);
}
