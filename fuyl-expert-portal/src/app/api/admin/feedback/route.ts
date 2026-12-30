import { NextResponse } from "next/server";
import { TAG_LABEL } from "@/lib/feedback";
import { currentAdmin } from "@/server/admin-session";
import { listFeedback, type RatingFilter } from "@/server/feedback";

const FILTERS = ["all", "low", "high", "1", "2", "3", "4", "5"];

/** A cell that spreadsheets won't run as a formula. */
const cell = (v: string) => {
  const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export async function GET(req: Request) {
  const a = await currentAdmin();
  if (!a) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const u = new URL(req.url);
  const r = u.searchParams.get("rating") ?? "all";
  const rating = (FILTERS.includes(r) ? r : "all") as RatingFilter;
  const { rows } = await listFeedback({ rating, expertId: u.searchParams.get("expert") || undefined, limit: 10_000 });
  const lines = [["Rated on", "Call date", "Rating", "Tags", "Comment", "Expert", "Customer", "Customer phone"].join(",")];
  for (const x of rows)
    lines.push(
      [x.at.slice(0, 10), x.slotStart.slice(0, 10), String(x.rating), x.tags.map((t) => TAG_LABEL[t] ?? t).join("; "), x.comment ?? "", x.expertName, x.visitorName, x.visitorPhone.replace(/^\+/, "")]
        .map(cell)
        .join(","),
    );
  return new NextResponse(`\uFEFF${lines.join("\r\n")}`, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="fuyl-feedback.csv"`, "Cache-Control": "no-store" },
  });
}
