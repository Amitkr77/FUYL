import "server-only";
import { readFile, type StoredFile } from "./files";

/** A private file as a download: never cached, never sniffed. */
export async function fileResponse(file: StoredFile & { filename: string; contentType: string }) {
  let data: Buffer;
  try {
    data = await readFile(file);
  } catch (err) {
    console.error("[files] read failed", err);
    return new Response("The file couldn't be loaded. Please try again.", { status: 502, headers: { "cache-control": "no-store" } });
  }
  return new Response(new Uint8Array(data), {
    headers: {
      "content-type": file.contentType,
      "content-disposition": `attachment; filename="${file.filename.replace(/[^\w.\- ]/g, "_")}"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

/** An expert's profile photo, shown inline. The URL carries ?v=<photoAt>, so a cached copy is replaced when it changes. */
export async function photoResponse(photo: StoredFile & { contentType?: string }) {
  let data: Buffer;
  try {
    data = await readFile(photo);
  } catch (err) {
    console.error("[files] photo read failed", err);
    return new Response("The photo couldn't be loaded.", { status: 502, headers: { "cache-control": "no-store" } });
  }
  return new Response(new Uint8Array(data), {
    headers: {
      "content-type": photo.contentType ?? "image/jpeg",
      "content-disposition": "inline",
      "cache-control": "private, max-age=86400",
      "x-content-type-options": "nosniff",
    },
  });
}
