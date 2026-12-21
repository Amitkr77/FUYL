import { batchBankRows } from "@/server/admin-queries";
import { currentAdmin } from "@/server/admin-session";
import { audit } from "@/server/audit";
import { decrypt } from "@/server/crypto";

/** A cell for Excel: quoted, and never read as a formula. */
function cell(v: string | number | undefined) {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

/** The bank payment file for an approved batch: full account numbers, so super admins only, and every download is logged. */
export async function GET(_req: Request, ctx: RouteContext<"/api/admin/payouts/[id]/bank">) {
  const admin = await currentAdmin();
  if (!admin) return new Response("Admin sign-in required", { status: 401 });
  if (admin.role !== "super_admin") return new Response("Only a super admin can download bank details", { status: 403 });
  const { id } = await ctx.params;
  const { payouts, experts } = await batchBankRows(id);
  if (!payouts.length) return new Response("No approved, unpaid payouts in this batch", { status: 404 });

  const header = ["Payout id", "Expert", "Code", "Method", "UPI ID", "Account name", "Account number", "IFSC", "Amount (INR)", "Narration"];
  const lines = [header.map(cell).join(",")];
  for (const p of payouts) {
    const e = experts.get(p.expertId);
    // The details captured when the batch was prepared (older batches: the expert's current details).
    const pay = p.payTo?.method ? p.payTo : e?.payout;
    let account = "";
    try {
      account = pay?.bankAccountEnc ? decrypt(pay.bankAccountEnc) : "";
    } catch {
      account = "UNREADABLE: check PII_ENCRYPTION_KEY";
    }
    lines.push(
      [p.id, e?.fullName ?? p.expertName, e?.code, pay?.method, pay?.method === "upi" ? pay.upiId : "", pay?.accountName, account, pay?.ifsc, p.net.toFixed(2), `FUYL commission ${p.period}`]
        .map(cell)
        .join(","),
    );
  }
  await audit({ actor: admin.id, action: "payout.bank_file_downloaded", object: id, after: { rows: payouts.length } });
  return new Response(lines.join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="fuyl-payouts-${id}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
