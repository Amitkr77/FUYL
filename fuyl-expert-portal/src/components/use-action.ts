"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import type { ActionResult } from "@/server/actions";

/** Run a server action in a transition and toast its result. */
export function useAction() {
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<ActionResult>, onOk?: (r: Extract<ActionResult, { ok: true }>) => void) =>
    start(async () => {
      try {
        const r = await fn();
        if (r.ok) {
          if (r.message) toast.success(r.message);
          onOk?.(r);
        } else {
          toast.error(r.error);
        }
      } catch {
        toast.error("Something went wrong. Please try again.");
      }
    });
  return { pending, run };
}
