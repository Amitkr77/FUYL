import { currentAdmin } from "@/server/admin-session";
import { connectDB } from "@/server/db";
import { photoResponse } from "@/server/file-response";
import type { StoredFile } from "@/server/files";
import { ExpertModel } from "@/server/models";

/** Any expert's profile photo, for the FUYL team. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const admin = await currentAdmin();
  if (!admin) return new Response("Admin sign-in required", { status: 401 });
  const { id } = await ctx.params;
  await connectDB();
  const e = await ExpertModel.findById(id).select("+photo").lean<{ photo?: StoredFile & { contentType?: string } }>();
  if (!e?.photo) return new Response("Not found", { status: 404 });
  return photoResponse(e.photo);
}
