import type { Types } from "mongoose";
import { currentAdmin } from "@/server/admin-session";
import { connectDB } from "@/server/db";
import { fileResponse } from "@/server/file-response";
import { ContentModel } from "@/server/models";

/** An uploaded content file, for review. */
export async function GET(_req: Request, ctx: RouteContext<"/api/admin/content/[id]">) {
  const admin = await currentAdmin();
  if (!admin) return new Response("Admin sign-in required", { status: 401 });
  const { id } = await ctx.params;
  await connectDB();
  const item = await ContentModel.findById(id).lean<{ file?: { fileId: Types.ObjectId; filename: string; contentType: string } }>();
  if (!item?.file?.fileId) return new Response("Not found", { status: 404 });
  return fileResponse(item.file);
}
