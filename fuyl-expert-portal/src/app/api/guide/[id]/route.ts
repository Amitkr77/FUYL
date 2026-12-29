import { currentAdmin } from "@/server/admin-session";
import { connectDB } from "@/server/db";
import { readFile, type StoredFile } from "@/server/files";
import { GuideItemModel } from "@/server/models";
import { currentExpert } from "@/server/session";

/** A "How it works" picture, flowchart, PDF or small video, shown inline to signed-in experts and the FUYL team. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const [expert, admin] = await Promise.all([currentExpert(), currentAdmin()]);
  if (!expert && !admin) return new Response("Sign-in required", { status: 401 });
  const { id } = await ctx.params;
  await connectDB();
  const item = await GuideItemModel.findById(id).select("+file").lean<{ live?: boolean; file?: StoredFile & { contentType: string; filename?: string } }>();
  // Experts see only what's live; the team can preview drafts.
  if (!item?.file || (!admin && !item.live)) return new Response("Not found", { status: 404 });
  let data: Buffer;
  try {
    data = await readFile(item.file);
  } catch (err) {
    console.error("[guide] read failed", err);
    return new Response("The file couldn't be loaded.", { status: 502, headers: { "cache-control": "no-store" } });
  }
  return new Response(new Uint8Array(data), {
    headers: {
      "content-type": item.file.contentType,
      "content-disposition": `inline; filename="${(item.file.filename ?? "file").replace(/[^\w.\- ]/g, "_")}"`,
      "cache-control": "private, max-age=3600",
      "x-content-type-options": "nosniff",
    },
  });
}
