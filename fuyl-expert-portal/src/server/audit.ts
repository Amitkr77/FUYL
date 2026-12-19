import "server-only";
import { newId } from "./crypto";
import { AuditModel } from "./models";

/** Append-only audit trail (spec: "every approval, attribution change, plan change and payout is logged"). */
export async function audit(entry: { actor: string; action: string; object: string; before?: unknown; after?: unknown; ip?: string }) {
  try {
    await AuditModel.create({ _id: newId("aud"), ...entry, at: new Date() });
  } catch (err) {
    console.error("[audit] could not write entry", entry.action, err instanceof Error ? err.message : err);
  }
}
