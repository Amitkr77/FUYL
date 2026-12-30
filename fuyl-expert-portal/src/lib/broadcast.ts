/**
 * Bulk WhatsApp helpers shared by the admin screen (in the browser) and the
 * server: reading an uploaded CSV, cleaning phone numbers and filling a
 * template's numbered blanks.
 */

export const MAX_RECIPIENTS = 5000;

/** A Meta template that can be used for a bulk send (body blanks only). */
export interface BulkTemplate {
  name: string;
  language: string;
  category: string;
  body: string;
  footer?: string;
  buttons: string[];
  /** How many {{n}} blanks the body has. */
  params: number;
}

/** Reads CSV text (commas or semicolons, quoted fields, a header row). */
export function parseCsv(text: string): { headers: string[]; rows: string[][] } {
  const src = text.replace(/^\uFEFF/, "");
  const firstLine = src.split(/\r?\n/, 1)[0] ?? "";
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const out: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === sep) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      out.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    out.push(row);
  }
  const rows = out.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ""));
  const [headers = [], ...body] = rows;
  return { headers: headers.map((h, i) => h || `Column ${i + 1}`), rows: body };
}

/** Guesses which column holds the phone number, and which the name. */
export function guessColumns(headers: string[]): { phone: number; name: number } {
  const find = (re: RegExp) => headers.findIndex((h) => re.test(h.toLowerCase()));
  const phone = find(/whats\s*app|mobile|phone|contact|number|^mob/);
  const full = find(/^(full\s*)?name$/);
  return { phone, name: full >= 0 ? full : find(/name/) };
}

/**
 * A phone number as WhatsApp expects it ("+919876543210"). Ten-digit Indian
 * mobiles get +91; other countries need their code with a leading + or 00.
 */
export function cleanPhone(raw: string): string | null {
  let s = raw.trim().replace(/[\s().-]/g, "");
  if (s.startsWith("00")) s = `+${s.slice(2)}`;
  const digits = s.replace(/^\+/, "");
  if (!/^\d+$/.test(digits)) return null;
  const local = digits.replace(/^0(?=\d{10}$)/, "").replace(/^91(?=[6-9]\d{9}$)/, "");
  if (/^[6-9]\d{9}$/.test(local)) return `+91${local}`;
  if (s.startsWith("+") && digits.length >= 8 && digits.length <= 15) return `+${digits}`;
  return null;
}

/** How many {{n}} blanks a template body has. */
export function paramCount(body: string): number {
  return Math.max(0, ...[...body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1])));
}

/** WhatsApp refuses line breaks, tabs and long runs of spaces inside a blank. */
export function cleanParam(v: string): string {
  return v
    .replace(/[\r\n\t]+/g, " ")
    .replace(/ {4,}/g, "   ")
    .trim()
    .slice(0, 1000);
}

/** The message a person would get, for previews. */
export function fillBody(body: string, vars: string[]): string {
  return body.replace(/\{\{(\d+)\}\}/g, (_, n) => vars[Number(n) - 1] || `{{${n}}}`);
}
