import "server-only";
import { AdminAuthError, requireAdmin, type AdminRole } from "@/lib/admin/auth";

export type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string; issues?: { path: string; message: string }[] };

/** Run an admin action with a role check; auth failures become a safe message. */
export async function guarded<T extends object>(roles: AdminRole[], fn: (actor: { email: string; id: string }) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    const admin = await requireAdmin(roles);
    return await fn(admin);
  } catch (err) {
    if (err instanceof AdminAuthError) return { ok: false, error: err.message };
    console.error("[admin action]", err);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}
