import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { currentAdmin } from "@/server/admin-session";

/** A ready-to-fill Excel list for Bulk WhatsApp: the columns the screen expects, two example rows. */
export async function GET() {
  const a = await currentAdmin();
  if (!a) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("List");
  ws.columns = [
    { header: "Name", key: "name", width: 24 },
    // Text, so Excel keeps every digit of the number instead of turning it into 9.87654E+09.
    { header: "Phone", key: "phone", width: 18, style: { numFmt: "@" } },
    { header: "Email", key: "email", width: 28 },
    { header: "Update", key: "update", width: 50 },
  ];
  ws.addRow({ name: "Ananya Sharma", phone: "9876543210", email: "ananya@example.com", update: "Our new Picture guide is live." });
  ws.addRow({ name: "Rahul Verma", phone: "+91 90000 00002", email: "", update: "" });
  ws.getRow(1).font = { bold: true };
  ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8F0EA" } };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  for (let r = 4; r <= 5003; r++) ws.getCell(`B${r}`).numFmt = "@";

  const help = wb.addWorksheet("How to fill");
  help.getColumn(1).width = 100;
  [
    "How to fill the List sheet",
    "",
    "• One person per row. Keep the header row.",
    "• Phone: a 10-digit Indian mobile (9876543210), or with +91. Numbers from other countries need their + code.",
    "• Name: used to greet people (Hi Ananya). Leave it empty if you don't have it.",
    "• Email is optional and isn't used for WhatsApp.",
    "• Update: only for templates with a free-text part (like fuyl_expert_update). You can also type one text for everyone on the screen.",
    "• You can add more columns. On the screen you choose which column fills each part of the message.",
    "• Repeated numbers are sent once, and people who replied STOP are always left out.",
    "• Delete the two example rows before uploading.",
  ].forEach((t, i) => {
    help.getCell(`A${i + 1}`).value = t;
    if (i === 0) help.getCell("A1").font = { bold: true, size: 13 };
  });

  const buf = await wb.xlsx.writeBuffer();
  return new NextResponse(Buffer.from(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="fuyl-bulk-whatsapp-sample.xlsx"',
      "Cache-Control": "no-store",
    },
  });
}
