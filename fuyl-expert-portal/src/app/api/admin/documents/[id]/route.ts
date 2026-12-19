import type { Types } from "mongoose";
import { currentAdmin } from "@/server/admin-session";
import { audit } from "@/server/audit";
import { connectDB } from "@/server/db";
import { fileResponse } from "@/server/file-response";
import { DocumentModel } from "@/server/models";

/** Any expert's document, for FUYL's review team. Every download is logged. */
export async function GET(_req: Request, ctx: RouteContext<"/api/admin/documents/[id]">) {
  const admin = await currentAdmin();
  if (!admin) return new Response("Admin sign-in required", { status: 401 });
  const { id } = await ctx.params;
  await connectDB();
  const doc = await DocumentModel.findById(id).lean<{ fileId: Types.ObjectId; filename: string; contentType: string; expertId: string }>();
  if (!doc) return new Response("Not found", { status: 404 });
  await audit({ actor: admin.id, action: "document.viewed", object: id, after: { expertId: doc.expertId } });
  return fileResponse(doc);
}
