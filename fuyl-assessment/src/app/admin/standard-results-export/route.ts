import { AdminAuthError, audit, requireAdmin } from "@/lib/admin/auth";
import { toCsv } from "@/lib/admin/csv";
import { parseFilters, resultsExport } from "@/std/admin";

export const dynamic = "force-dynamic";

/** Anonymous results (no name, phone, email or free text), one row per assessment, following the dashboard filters. Admins only; audit-logged. */
export async function GET(req: Request) {
  let admin;
  try {
    admin = await requireAdmin(["admin"]);
  } catch (err) {
    return new Response(err instanceof AdminAuthError ? err.message : "Forbidden", { status: 403 });
  }
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const { header, rows } = await resultsExport(parseFilters(sp));
  await audit(admin.email, "std.results.export", undefined, { rows: rows.length, filters: sp });
  return new Response("\uFEFF" + toCsv(header, rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="fuyl-assessment-results-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
