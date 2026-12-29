import "server-only";
import { createHash } from "node:crypto";
import { env } from "./env";

/**
 * Cloudinary storage for uploaded files, over its REST API (no SDK).
 * Every file is uploaded as type "authenticated", so it has no public URL:
 * the app downloads it with a short-lived signed request and serves it
 * through its own session-checked routes. Configured with CLOUDINARY_URL
 * (cloudinary://API_KEY:API_SECRET@CLOUD_NAME).
 */

export type CloudResourceType = "raw" | "video";
export interface CloudRef {
  provider: "cloudinary";
  publicId: string;
  resourceType: CloudResourceType;
}

interface Creds {
  cloud: string;
  key: string;
  secret: string;
}

export function cloudinaryCreds(url = env().CLOUDINARY_URL): Creds | null {
  if (!url) return null;
  const m = /^cloudinary:\/\/([^:]+):([^@]+)@([^/?#]+)/.exec(url.trim());
  return m ? { key: decodeURIComponent(m[1]), secret: decodeURIComponent(m[2]), cloud: m[3] } : null;
}

export const cloudinaryConfigured = () => Boolean(cloudinaryCreds());

/** Cloudinary's request signature: SHA-1 of the sorted params, then the secret. */
export function sign(params: Record<string, string | number>, secret: string): string {
  const base = Object.keys(params)
    .filter((k) => params[k] !== "" && params[k] !== undefined)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  return createHash("sha1").update(base + secret).digest("hex");
}

function creds(): Creds {
  const c = cloudinaryCreds();
  if (!c) throw new Error("CLOUDINARY_URL is not set");
  return c;
}

const api = (c: Creds, resourceType: CloudResourceType, action: string) => `https://api.cloudinary.com/v1_1/${encodeURIComponent(c.cloud)}/${resourceType}/${action}`;
const now = () => Math.floor(Date.now() / 1000);

async function json<T>(res: Response, what: string): Promise<T> {
  const body = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok || body.error) throw new Error(`Cloudinary ${what} failed: ${body.error?.message ?? res.status}`);
  return body;
}

/** Upload privately. Videos go up as "video" (larger limit); everything else as "raw", byte for byte. */
export async function cloudUpload(data: Buffer, contentType: string, publicId: string): Promise<CloudRef> {
  const c = creds();
  const resourceType: CloudResourceType = contentType.startsWith("video/") ? "video" : "raw";
  const params = { public_id: publicId, timestamp: now(), type: "authenticated", overwrite: "false" };
  const form = new FormData();
  for (const [k, v] of Object.entries(params)) form.set(k, String(v));
  form.set("api_key", c.key);
  form.set("signature", sign(params, c.secret));
  form.set("file", new Blob([new Uint8Array(data)], { type: contentType }));
  const res = await fetch(api(c, resourceType, "upload"), { method: "POST", body: form, signal: AbortSignal.timeout(120_000) });
  const body = await json<{ public_id: string }>(res, "upload");
  return { provider: "cloudinary", publicId: body.public_id, resourceType };
}

/** Fetch the bytes through a signed private download link valid for one minute. */
export async function cloudDownload(ref: CloudRef): Promise<Buffer> {
  const c = creds();
  const params = { public_id: ref.publicId, type: "authenticated", timestamp: now(), expires_at: now() + 60 };
  const q = new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])), api_key: c.key, signature: sign(params, c.secret) });
  const res = await fetch(`${api(c, ref.resourceType, "download")}?${q}`, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`Cloudinary download failed: ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

export async function cloudDelete(ref: CloudRef): Promise<void> {
  const c = creds();
  const params = { public_id: ref.publicId, type: "authenticated", invalidate: "true", timestamp: now() };
  const form = new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])), api_key: c.key, signature: sign(params, c.secret) });
  const res = await fetch(api(c, ref.resourceType, "destroy"), { method: "POST", body: form, signal: AbortSignal.timeout(30_000) });
  const body = await json<{ result?: string }>(res, "delete");
  if (body.result !== "ok" && body.result !== "not found") throw new Error(`Cloudinary delete failed: ${body.result}`);
}

/**
 * A signed form for the browser to upload a "How it works" video straight to
 * Cloudinary, so large files never pass through the app (Vercel caps request
 * bodies at 4.5 MB). These go up as public "upload" assets under a random id:
 * training videos for experts, not private files.
 */
export function videoUploadTicket(publicId: string): { url: string; fields: Record<string, string> } | null {
  const c = cloudinaryCreds();
  if (!c) return null;
  const params = { public_id: publicId, timestamp: now(), overwrite: "false" };
  return {
    url: api(c, "video", "upload"),
    fields: { ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])), api_key: c.key, signature: sign(params, c.secret) },
  };
}

/** Our own uploaded videos only: a Cloudinary delivery URL for this account's cloud. */
export function isOurVideoUrl(url: string): boolean {
  const c = cloudinaryCreds();
  return Boolean(c && url.startsWith(`https://res.cloudinary.com/${c.cloud}/video/upload/`));
}
