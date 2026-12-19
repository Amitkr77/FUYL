import { AdminAuthError, audit, requireAdmin } from "@/lib/admin/auth";
import { toCsv } from "@/lib/admin/csv";
import { marketingExport } from "@/std/admin";

export const dynamic = "force-dynamic";

/** Marketing-consented contacts only (tick 2 given, not withdrawn, no deletion request). Admins only; audit-logged. */
export async function GET() {
  let admin;
  try {
    admin = await requireAdmin(["admin"]);
  } catch (err) {
    return new Response(err instanceof AdminAuthError ? err.message : "Forbidden", { status: 403 });
  }
  const rows = await marketingExport();
  await audit(admin.email, "std.contacts.export", undefined, { rows: rows.length });
  const csv = toCsv(["name", "whatsapp", "email", "last_seen"], rows.map((r) => [r.name, r.phone, r.email, r.lastSeen]));
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="fuyl-marketing-contacts-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
