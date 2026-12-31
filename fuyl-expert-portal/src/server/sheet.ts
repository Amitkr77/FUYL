import "server-only";
import ExcelJS from "exceljs";

/** One cell as the text a person sees, so phone numbers stored as numbers keep every digit. */
export function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return Number.isInteger(v) ? v.toFixed(0) : String(v);
  if (typeof v === "string") return v.trim();
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("richText" in v) return v.richText.map((t) => t.text).join("").trim();
    if ("text" in v && typeof v.text === "string") return v.text.trim(); // hyperlink
    if ("result" in v) return cellText(v.result as ExcelJS.CellValue); // formula
    if ("error" in v) return "";
  }
  return String(v).trim();
}

/** The first sheet that has data, as a header row and rows of text (like parseCsv). */
export async function readXlsx(buf: ArrayBuffer): Promise<{ headers: string[]; rows: string[][] }> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const ws = wb.worksheets.find((s) => s.actualRowCount > 0);
  if (!ws) return { headers: [], rows: [] };
  const grid: string[][] = [];
  ws.eachRow({ includeEmpty: false }, (row) => {
    const cells: string[] = [];
    for (let c = 1; c <= ws.columnCount; c++) cells.push(cellText(row.getCell(c).value));
    if (cells.some(Boolean)) grid.push(cells);
  });
  const [head = [], ...rows] = grid;
  // Drop columns that are empty everywhere, then name any blank header.
  const keep = head.map((_, i) => head[i] || rows.some((r) => r[i]));
  const headers = head.map((h, i) => h || `Column ${i + 1}`).filter((_, i) => keep[i]);
  return { headers, rows: rows.map((r) => r.filter((_, i) => keep[i])) };
}
