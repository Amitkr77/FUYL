import { describe, expect, it } from "vitest";
import { cleanParam, cleanPhone, fillBody, guessColumns, paramCount, parseCsv } from "./broadcast";

describe("parseCsv", () => {
  it("reads a header and rows, with quotes and commas inside", () => {
    const { headers, rows } = parseCsv('\uFEFFName,Phone,Note\r\n"Rao, Ananya",98765 43210,"said ""hi"""\n\nKabir,+91-9876500002,\n');
    expect(headers).toEqual(["Name", "Phone", "Note"]);
    expect(rows).toEqual([
      ["Rao, Ananya", "98765 43210", 'said "hi"'],
      ["Kabir", "+91-9876500002", ""],
    ]);
  });
  it("reads semicolon files from Excel", () => {
    expect(parseCsv("name;mobile\nA;9876543210").rows).toEqual([["A", "9876543210"]]);
  });
});

describe("guessColumns", () => {
  it("finds the phone and name columns", () => {
    expect(guessColumns(["Email", "Full name", "WhatsApp number"])).toEqual({ phone: 2, name: 1 });
    expect(guessColumns(["first name", "Mobile"])).toEqual({ phone: 1, name: 0 });
  });
});

describe("cleanPhone", () => {
  it("adds +91 to Indian mobiles in any common format", () => {
    for (const p of ["9876543210", "098765 43210", "+91 98765-43210", "919876543210", "(98765) 43210"]) expect(cleanPhone(p)).toBe("+919876543210");
  });
  it("keeps other countries with their code", () => {
    expect(cleanPhone("+44 7700 900123")).toBe("+447700900123");
    expect(cleanPhone("00447700900123")).toBe("+447700900123");
  });
  it("refuses what isn't a mobile number", () => {
    for (const p of ["", "12345", "5876543210", "abc", "+12"]) expect(cleanPhone(p)).toBeNull();
  });
});

describe("templates", () => {
  it("counts blanks and fills them", () => {
    expect(paramCount("Hi {{1}}, {{2}} and {{2}}")).toBe(2);
    expect(paramCount("No blanks")).toBe(0);
    expect(fillBody("Hi {{1}}, {{2}}", ["Ananya"])).toBe("Hi Ananya, {{2}}");
  });
  it("cleans blank values the way WhatsApp requires", () => {
    expect(cleanParam("  line one\nline two\t      end ")).toBe("line one line two   end");
  });
});
