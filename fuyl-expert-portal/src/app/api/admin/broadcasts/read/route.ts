import { NextResponse } from "next/server";
import { MAX_RECIPIENTS } from "@/lib/broadcast";
import { currentAdmin } from "@/server/admin-session";
import { readXlsx } from "@/server/sheet";

/** Reads an uploaded Excel (.xlsx) list for Bulk WhatsApp and returns its rows as text. Nothing is stored. */
export async function POST(req: Request) {
  const a = await currentAdmin();
  if (!a || a.role !== "super_admin") return NextResponse.json({ error: "Only super admins can send bulk messages." }, { status: 403 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "No file was sent." }, { status: 400 });
  if (file.size > 5 * 1024 * 1024) return NextResponse.json({ error: "That file is over 5 MB. Split the list into smaller files." }, { status: 400 });
  const buf = await file.arrayBuffer();
  const head = new Uint8Array(buf.slice(0, 4));
  if (!(head[0] === 0x50 && head[1] === 0x4b)) return NextResponse.json({ error: "That isn't an Excel .xlsx file. Save it as .xlsx or CSV and try again." }, { status: 400 });
  try {
    const { headers, rows } = await readXlsx(buf);
    if (rows.length > MAX_RECIPIENTS * 2) return NextResponse.json({ error: `That sheet has ${rows.length.toLocaleString("en-IN")} rows. Split it into files of up to ${MAX_RECIPIENTS.toLocaleString("en-IN")}.` }, { status: 400 });
    return NextResponse.json({ headers, rows });
  } catch {
    return NextResponse.json({ error: "Couldn't read that Excel file. Open it in Excel or Google Sheets, save it again as .xlsx or CSV, and try again." }, { status: 400 });
  }
}
