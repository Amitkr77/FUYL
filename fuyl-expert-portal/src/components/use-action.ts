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
        toast.error("That didn't go through. Check your connection and try again.");
      }
    });
  return { pending, run };
}

/**
 * useTransition whose callback can't crash the page: if the server action
 * throws (network drop, request too large), it shows a toast instead.
 */
export function useSafeTransition(): [boolean, (fn: () => Promise<void>) => void] {
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<void>) =>
    start(async () => {
      try {
        await fn();
      } catch {
        toast.error("That didn't go through. Check your connection and try again.");
      }
    });
  return [pending, run];
}
