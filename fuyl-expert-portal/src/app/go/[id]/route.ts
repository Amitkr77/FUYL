import { connectDB } from "@/server/db";
import { env, productUrl } from "@/server/env";
import { ExpertModel, RecommendationModel } from "@/server/models";

/**
 * Tracked recommendation link: marks it Opened, then sends the client to the
 * Complete+ product page with the expert's code applied (Shopify's /discount/CODE link applies
 * it to the cart) and the ref kept for attribution.
 */
export async function GET(_: Request, ctx: RouteContext<"/go/[id]">) {
  const { id } = await ctx.params;
  const store = env().STORE_URL;
  const product = new URL(productUrl());
  if (!/^rec_[\w-]{6,20}$/.test(id)) return Response.redirect(store, 302);
  await connectDB();
  const rec = await RecommendationModel.findOneAndUpdate(
    { _id: id, status: "sent" },
    { $set: { status: "opened", openedAt: new Date() } },
    { returnDocument: "after" },
  ).lean<{ expertId: string }>() ?? (await RecommendationModel.findById(id).lean<{ expertId: string }>());
  if (!rec) return Response.redirect(product.toString(), 302);
  const e = await ExpertModel.findById(rec.expertId, { code: 1, refSlug: 1 }).lean<{ code?: string; refSlug?: string }>();
  const landing = `${product.pathname}${e?.refSlug ? `?ref=${encodeURIComponent(e.refSlug)}` : ""}`;
  const url = e?.code ? new URL(`/discount/${encodeURIComponent(e.code)}`, store) : new URL(landing, store);
  if (e?.code) url.searchParams.set("redirect", landing);
  // Also on the first URL, which Shopify records as the order's landing site.
  if (e?.refSlug) url.searchParams.set("ref", e.refSlug);
  return Response.redirect(url.toString(), 302);
}
