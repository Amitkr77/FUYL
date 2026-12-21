/** Message templates: {{variable}} placeholders, filled per message. */

export type Vars = Record<string, string | number | undefined>;

export function render(text: string, vars: Vars): string {
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k: string) => (vars[k] === undefined ? "" : String(vars[k])));
}

/** Variables a template uses, in first-seen order. */
export function variablesOf(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)) if (!out.includes(m[1])) out.push(m[1]);
  return out;
}

/**
 * WhatsApp body parameters in the order the approved template expects. Meta
 * rejects parameters containing new lines, tabs or more than four spaces in a
 * row, so those are flattened; an empty value becomes "-".
 */
export function orderedParams(params: string[], vars: Vars): string[] {
  return params.map((k) => {
    const v = vars[k] === undefined ? "" : String(vars[k]);
    const flat = v.replace(/[\r\n\t]+/g, " ").replace(/ {2,}/g, " ").trim();
    return flat || "-";
  });
}
