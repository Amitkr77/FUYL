import { connectDB } from "@/server/db";
import { env } from "@/server/env";
import { ExpertModel, RecommendationModel } from "@/server/models";

/** Tracked recommendation link: marks it Opened, then sends the client to the store with the expert's code and ref. */
export async function GET(_: Request, ctx: RouteContext<"/go/[id]">) {
  const { id } = await ctx.params;
  const store = env().STORE_URL;
  if (!/^rec_[\w-]{6,20}$/.test(id)) return Response.redirect(store, 302);
  await connectDB();
  const rec = await RecommendationModel.findOneAndUpdate(
    { _id: id, status: "sent" },
    { $set: { status: "opened", openedAt: new Date() } },
    { returnDocument: "after" },
  ).lean<{ expertId: string }>() ?? (await RecommendationModel.findById(id).lean<{ expertId: string }>());
  if (!rec) return Response.redirect(store, 302);
  const e = await ExpertModel.findById(rec.expertId, { code: 1, refSlug: 1 }).lean<{ code?: string; refSlug?: string }>();
  const url = new URL(store);
  if (e?.refSlug) url.searchParams.set("ref", e.refSlug);
  if (e?.code) url.searchParams.set("code", e.code);
  return Response.redirect(url.toString(), 302);
}
