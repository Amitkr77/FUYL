import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { currentAdmin } from "@/server/admin-session";
import { consultationReport, reportFilters } from "@/server/consultation-report";

/** Dates as real Excel dates, shown in IST. */
const ist = (iso?: string) => (iso ? new Date(new Date(iso).getTime() + 5.5 * 3_600_000) : null);
/** Keep text from being run as a formula when the sheet is opened. */
const safe = (v?: string) => (v && /^[=+\-@]/.test(v) ? `'${v}` : (v ?? ""));

export async function GET(req: Request) {
  const a = await currentAdmin();
  if (!a) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const { rows, customers } = await consultationReport(reportFilters(new URL(req.url).searchParams), 20_000);

  const wb = new ExcelJS.Workbook();
  wb.creator = "FUYL Experts";
  wb.created = new Date();

  const head = (ws: ExcelJS.Worksheet) => {
    ws.getRow(1).font = { bold: true };
    ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8F0EA" } };
    ws.views = [{ state: "frozen", ySplit: 1 }];
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columns.length } };
  };

  const ws = wb.addWorksheet("Consultations");
  ws.columns = [
    { header: "Call date", key: "date", width: 12, style: { numFmt: "dd-mmm-yyyy" } },
    { header: "Time (IST)", key: "time", width: 10, style: { numFmt: "hh:mm AM/PM" } },
    { header: "Customer", key: "name", width: 22 },
    { header: "Phone", key: "phone", width: 15 },
    { header: "Email", key: "email", width: 26 },
    { header: "Gender", key: "gender", width: 9 },
    { header: "Language", key: "language", width: 11 },
    { header: "Concern areas", key: "goals", width: 32 },
    { header: "Call type", key: "mode", width: 9 },
    { header: "Expert", key: "expert", width: 22 },
    { header: "Status", key: "status", width: 14 },
    { header: "Customer's booking", key: "visit", width: 12 },
    { header: "Total bookings by customer", key: "visits", width: 12 },
    { header: "Rating (out of 5)", key: "rating", width: 10 },
    { header: "What went well / wrong", key: "tags", width: 28 },
    { header: "Review", key: "comment", width: 40 },
    { header: "Rated on", key: "ratedAt", width: 12, style: { numFmt: "dd-mmm-yyyy" } },
    { header: "Ordered after call", key: "ordered", width: 10 },
    { header: "Wellness score", key: "wellness", width: 10 },
    { header: "Cancel reason", key: "cancel", width: 28 },
    { header: "Booked on", key: "booked", width: 12, style: { numFmt: "dd-mmm-yyyy" } },
  ];
  for (const r of rows) {
    const at = ist(r.slotStart);
    ws.addRow({
      date: at,
      time: at,
      name: safe(r.name),
      phone: r.phone.replace(/^\+/, ""),
      email: safe(r.email),
      gender: r.gender,
      language: r.language,
      goals: r.goals.join(", "),
      mode: r.mode === "phone" ? "Phone" : "Video",
      expert: r.expertName,
      status: r.statusLabel,
      visit: r.visits > 1 ? `${r.visit} of ${r.visits}` : "First",
      visits: r.visits,
      rating: r.rating ?? null,
      tags: r.tags.join(", "),
      comment: safe(r.comment),
      ratedAt: ist(r.ratedAt),
      ordered: r.ordered ? "Yes" : "No",
      wellness: r.wellness ?? null,
      cancel: safe(r.cancelReason),
      booked: ist(r.bookedAt),
    });
  }
  ws.getColumn("comment").alignment = { wrapText: true, vertical: "top" };
  head(ws);

  const cs = wb.addWorksheet("By customer");
  cs.columns = [
    { header: "Customer", key: "name", width: 22 },
    { header: "Phone", key: "phone", width: 15 },
    { header: "Email", key: "email", width: 26 },
    { header: "Bookings", key: "bookings", width: 10 },
    { header: "Completed", key: "completed", width: 10 },
    { header: "First call", key: "first", width: 12, style: { numFmt: "dd-mmm-yyyy" } },
    { header: "Latest call", key: "last", width: 12, style: { numFmt: "dd-mmm-yyyy" } },
    { header: "Experts", key: "experts", width: 30 },
    { header: "Concern areas", key: "goals", width: 32 },
    { header: "Average rating", key: "rating", width: 10 },
    { header: "Ordered", key: "ordered", width: 9 },
  ];
  for (const c of customers)
    cs.addRow({
      name: safe(c.name),
      phone: c.phone.replace(/^\+/, ""),
      email: safe(c.email),
      bookings: c.bookings,
      completed: c.completed,
      first: ist(c.firstAt),
      last: ist(c.lastAt),
      experts: c.experts.join(", "),
      goals: c.goals.join(", "),
      rating: c.averageRating,
      ordered: c.ordered ? "Yes" : "No",
    });
  head(cs);

  const buf = await wb.xlsx.writeBuffer();
  const day = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
  return new NextResponse(Buffer.from(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="fuyl-consultations-${day}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
