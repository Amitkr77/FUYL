import "server-only";
import type { Types } from "mongoose";
import { readFile } from "./files";

/** A private file as a download: never cached, never sniffed. */
export async function fileResponse(file: { fileId: Types.ObjectId; filename: string; contentType: string }) {
  const data = await readFile(file.fileId);
  return new Response(new Uint8Array(data), {
    headers: {
      "content-type": file.contentType,
      "content-disposition": `attachment; filename="${file.filename.replace(/[^\w.\- ]/g, "_")}"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
