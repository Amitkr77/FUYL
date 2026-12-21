import { connectDB } from "@/server/db";
import { fileResponse } from "@/server/file-response";
import type { StoredFile } from "@/server/files";
import { DocumentModel } from "@/server/models";
import { currentExpert } from "@/server/session";

/** An expert's own uploaded document. Never cached, always as a download. */
export async function GET(_req: Request, ctx: RouteContext<"/api/documents/[id]">) {
  const expert = await currentExpert();
  if (!expert) return new Response("Sign in required", { status: 401 });
  const { id } = await ctx.params;
  await connectDB();
  const doc = await DocumentModel.findOne({ _id: id, expertId: expert.id }).lean<StoredFile & { filename: string; contentType: string }>();
  if (!doc) return new Response("Not found", { status: 404 });
  return fileResponse(doc);
}
