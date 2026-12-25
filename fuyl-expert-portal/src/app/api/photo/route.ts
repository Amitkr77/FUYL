import { connectDB } from "@/server/db";
import { photoResponse } from "@/server/file-response";
import type { StoredFile } from "@/server/files";
import { ExpertModel } from "@/server/models";
import { currentExpert } from "@/server/session";

/** The signed-in expert's own profile photo. */
export async function GET() {
  const expert = await currentExpert();
  if (!expert) return new Response("Sign in required", { status: 401 });
  await connectDB();
  const e = await ExpertModel.findById(expert.id).select("+photo").lean<{ photo?: StoredFile & { contentType?: string } }>();
  if (!e?.photo) return new Response("Not found", { status: 404 });
  return photoResponse(e.photo);
}
