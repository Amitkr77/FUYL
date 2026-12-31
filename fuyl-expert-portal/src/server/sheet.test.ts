import ExcelJS from "exceljs";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("readXlsx", () => {
  it("reads the first sheet as text, keeping every digit of phone numbers", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("List");
    ws.addRow(["Name", "Phone", "", "City"]);
    ws.addRow([{ richText: [{ text: "Ana" }, { text: "nya" }] }, 9876543210, "", { formula: "UPPER(\"pune\")", result: "PUNE" }]);
    ws.addRow([null, null, null, null]);
    ws.addRow(["Kabir", "+91 90000 00002", "", { text: "Mumbai", hyperlink: "https://x.test" }]);
    const { readXlsx } = await import("./sheet");
    const r = await readXlsx((await wb.xlsx.writeBuffer()) as ArrayBuffer);
    expect(r.headers).toEqual(["Name", "Phone", "City"]);
    expect(r.rows).toEqual([
      ["Ananya", "9876543210", "PUNE"],
      ["Kabir", "+91 90000 00002", "Mumbai"],
    ]);
  });
});
