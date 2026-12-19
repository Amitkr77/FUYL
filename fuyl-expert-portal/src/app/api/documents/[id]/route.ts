import type { Types } from "mongoose";
import { connectDB } from "@/server/db";
import { readFile } from "@/server/files";
import { DocumentModel } from "@/server/models";
import { currentExpert } from "@/server/session";

/** An expert's own uploaded document. Never cached, always as a download. */
export async function GET(_req: Request, ctx: RouteContext<"/api/documents/[id]">) {
  const expert = await currentExpert();
  if (!expert) return new Response("Sign in required", { status: 401 });
  const { id } = await ctx.params;
  await connectDB();
  const doc = await DocumentModel.findOne({ _id: id, expertId: expert.id }).lean<{ fileId: Types.ObjectId; filename: string; contentType: string }>();
  if (!doc) return new Response("Not found", { status: 404 });
  const data = await readFile(doc.fileId);
  return new Response(new Uint8Array(data), {
    headers: {
      "content-type": doc.contentType,
      "content-disposition": `attachment; filename="${doc.filename.replace(/"/g, "")}"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
