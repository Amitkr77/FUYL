import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { connectDB } from "../db";
import { WebhookEventModel } from "../models";

export function hmacMatches(raw: string, secret: string, given: string | null, encoding: "hex" | "base64"): boolean {
  if (!given) return false;
  const want = createHmac("sha256", secret).update(raw, "utf8").digest();
  let got: Buffer;
  try {
    got = Buffer.from(given.trim(), encoding);
  } catch {
    return false;
  }
  return got.length === want.length && timingSafeEqual(got, want);
}

/** True the first time an event id is seen; false for a retry already processed. */
export async function firstDelivery(id: string, source: string, topic: string): Promise<boolean> {
  await connectDB();
  try {
    await WebhookEventModel.create({ _id: `${source}:${id}`, source, topic });
    return true;
  } catch (err) {
    if ((err as { code?: number }).code === 11000) return false;
    throw err;
  }
}

export async function forgetDelivery(id: string, source: string) {
  await WebhookEventModel.deleteOne({ _id: `${source}:${id}` });
}
