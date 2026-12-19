import "server-only";
import { Types } from "mongoose";

/**
 * Lean Mongo document → plain domain object: `_id` becomes `id`, Dates become
 * ISO strings, ObjectIds become strings. Safe to pass to Client Components.
 */
function convert(v: unknown): unknown {
  if (v instanceof Date) return v.toISOString();
  if (v instanceof Types.ObjectId) return v.toString();
  if (Array.isArray(v)) return v.map(convert);
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v)) {
      if (val === undefined || val === null) continue;
      out[k === "_id" ? "id" : k] = convert(val);
    }
    return out;
  }
  return v;
}

export const plain = <T>(doc: unknown): T => convert(doc) as T;
export const plainAll = <T>(docs: unknown[]): T[] => docs.map((d) => plain<T>(d));
