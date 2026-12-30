import { currentAdmin } from "@/server/admin-session";
import { failedCsv } from "@/server/broadcasts";

/** The people a bulk WhatsApp send couldn't reach, as CSV to fix and upload again. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const admin = await currentAdmin();
  if (!admin) return new Response("Admin sign-in required", { status: 401 });
  if (admin.role !== "super_admin") return new Response("Only a super admin can download this list", { status: 403 });
  const { id } = await ctx.params;
  return new Response(`\uFEFF${await failedCsv(id)}`, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="whatsapp-failed-${id}.csv"`, "Cache-Control": "no-store" },
  });
}
