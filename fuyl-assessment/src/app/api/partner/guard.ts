import "server-only";
import { fail } from "@/lib/api";
import { partnerAuthorised, partnerSecret } from "@/std/share";

/** Server-to-server calls from the expert portal only: 503 while linking is off, 401 without the shared secret. */
export function partnerGuard(req: Request): Response | null {
  if (!partnerSecret()) return fail("Linking with the expert portal isn't set up.", 503);
  if (!partnerAuthorised(req)) return fail("Unauthorised.", 401);
  return null;
}

export const noStore = { "Cache-Control": "no-store" };
